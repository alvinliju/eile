{
  description = "Eile — local-first period tracker & zero-knowledge Rust sync server";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-25.05";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs = { self, nixpkgs, flake-utils }:
    let
      # Declarative NixOS module (Caddy auto-HTTPS + hardened eile-blobstore + firewall)
      eileModule = import ./nix/module.nix { inherit self; };
    in
    flake-utils.lib.eachDefaultSystem (system:
      let
        pkgs = import nixpkgs { inherit system; };

        # Pure reproducible build of the zero-dependency Rust sync & blob server.
        # Compiles directly with rustc (no external Cargo crates, zero hash drift).
        blobstore = pkgs.stdenv.mkDerivation {
          pname = "eile-blobstore";
          version = "0.1.0";
          src = ./blobstore;

          nativeBuildInputs = [ pkgs.rustc ];

          buildPhase = ''
            runHook preBuild
            rustc --edition 2021 -C opt-level=3 -C lto=thin -C strip=symbols \
              src/main.rs -o eile-blobstore
            runHook postBuild
          '';

          installPhase = ''
            runHook preInstall
            mkdir -p $out/bin
            cp eile-blobstore $out/bin/eile-blobstore
            runHook postInstall
          '';

          meta = with pkgs.lib; {
            description = "Zero-dependency zero-knowledge encrypted sync and blob server for Eile";
            license = licenses.mit;
            mainProgram = "eile-blobstore";
          };
        };

        # Pure Nix check: compiles and runs all Rust unit + HTTP integration tests.
        blobstore-tests = pkgs.stdenv.mkDerivation {
          pname = "eile-blobstore-tests";
          version = "0.1.0";
          src = ./blobstore;

          nativeBuildInputs = [ pkgs.rustc ];

          buildPhase = ''
            rustc --edition 2021 --test src/main.rs -o eile-blobstore-tests
          '';

          doCheck = true;
          checkPhase = ''
            ./eile-blobstore-tests
          '';

          installPhase = ''
            mkdir -p $out
            echo "ok" > $out/result
          '';
        };

        # SST / Terraform-style single-command deploy CLI with --plan, health check & auto-rollback.
        deployApp = pkgs.writeShellApplication {
          name = "eile-deploy";
          runtimeInputs = [ pkgs.openssh pkgs.rsync pkgs.curl pkgs.coreutils ];
          text = ''
            set -euo pipefail

            MODE="apply"
            HOST="''${HETZNER_HOST:-}"
            USER="''${HETZNER_USER:-root}"
            SSH_KEY="''${HETZNER_SSH_KEY_FILE:-}"
            WEB_DIST="''${EILE_WEB_DIST:-./frontend/dist}"
            BIN="${blobstore}/bin/eile-blobstore"

            while [[ $# -gt 0 ]]; do
              case "$1" in
                --plan) MODE="plan"; shift ;;
                --apply) MODE="apply"; shift ;;
                --host) HOST="$2"; shift 2 ;;
                --user) USER="$2"; shift 2 ;;
                --key) SSH_KEY="$2"; shift 2 ;;
                --web-dist) WEB_DIST="$2"; shift 2 ;;
                -h|--help)
                  echo "Usage: nix run .#deploy -- [--plan|--apply] --host <ip-or-host> [--user root] [--key ~/.ssh/id_ed25519] [--web-dist ./frontend/dist]"
                  exit 0
                  ;;
                *) echo "Unknown flag: $1" >&2; exit 1 ;;
              esac
            done

            if [[ -z "$HOST" ]]; then
              echo "error: set --host <ip-or-host> or HETZNER_HOST" >&2
              exit 1
            fi

            BIN_HASH="$(sha256sum "$BIN" | awk '{print $1}' | cut -c1-12)"
            TARGET="''${USER}@''${HOST}"
            SSH_OPTS=(-o StrictHostKeyChecking=accept-new -o ConnectTimeout=10)
            if [[ -n "$SSH_KEY" ]]; then
              SSH_OPTS+=(-i "$SSH_KEY")
            fi

            echo "Eile Nix Deployment Plan"
            echo "  mode:       $MODE"
            echo "  target:     $TARGET"
            echo "  blobstore:  $BIN (sha256:$BIN_HASH)"
            if [[ -d "$WEB_DIST" ]]; then
              echo "  web bundle: $WEB_DIST -> /var/www/eile/dist/"
            else
              echo "  web bundle: skipped ($WEB_DIST not present)"
            fi
            echo "  rollback:   automatic on failed /api/v1/blobs/health check"

            if [[ "$MODE" == "plan" ]]; then
              echo ""
              echo "Plan complete (dry run). Pass --apply to deploy."
              exit 0
            fi

            echo ""
            echo "[1/4] Preparing remote directories..."
            ssh "''${SSH_OPTS[@]}" "$TARGET" \
              "mkdir -p /var/www/eile/dist /var/www/eile/downloads /var/lib/eile-blobstore/data /etc/eile"

            if [[ -d "$WEB_DIST" ]]; then
              echo "[2/4] Syncing static web bundle..."
              rsync -az --delete -e "ssh ''${SSH_OPTS[*]}" \
                "$WEB_DIST/" "$TARGET:/var/www/eile/dist/"
            else
              echo "[2/4] Skipping web bundle sync."
            fi

            echo "[3/4] Uploading eile-blobstore (sha256:$BIN_HASH)..."
            scp "''${SSH_OPTS[@]}" "$BIN" "$TARGET:/usr/local/bin/eile-blobstore.new"

            echo "[4/4] Atomic swap, restart, and health verification..."
            ssh "''${SSH_OPTS[@]}" "$TARGET" 'bash -s' <<'REMOTE'
              set -euo pipefail
              chmod +x /usr/local/bin/eile-blobstore.new
              if [[ -f /usr/local/bin/eile-blobstore ]]; then
                cp -f /usr/local/bin/eile-blobstore /usr/local/bin/eile-blobstore.prev
              fi
              mv -f /usr/local/bin/eile-blobstore.new /usr/local/bin/eile-blobstore
              systemctl restart eile-blobstore

              for i in 1 2 3 4 5; do
                if curl -sf http://127.0.0.1:8081/api/v1/blobs/health >/dev/null; then
                  echo "Health check passed."
                  exit 0
                fi
                sleep 1
              done

              echo "Health check FAILED! Rolling back to previous binary..." >&2
              if [[ -f /usr/local/bin/eile-blobstore.prev ]]; then
                mv -f /usr/local/bin/eile-blobstore.prev /usr/local/bin/eile-blobstore
                systemctl restart eile-blobstore
              fi
              exit 1
REMOTE

            echo "Deploy succeeded."
          '';
        };
      in
      {
        packages = {
          inherit blobstore;
          default = blobstore;
        };

        checks = {
          inherit blobstore blobstore-tests;
        };

        apps = {
          deploy = {
            type = "app";
            program = "${deployApp}/bin/eile-deploy";
            meta.description = "Plan or apply an atomic Eile deployment with automatic rollback";
          };
          blobstore = {
            type = "app";
            program = "${blobstore}/bin/eile-blobstore";
            meta.description = "Run the zero-knowledge Eile sync and blob server";
          };
        };

        devShells.default = pkgs.mkShell {
          packages = [
            pkgs.rustc
            pkgs.cargo
            pkgs.nodejs_22
            pkgs.python312
            pkgs.caddy
            pkgs.rsync
            pkgs.curl
          ];
          shellHook = ''
            echo "Eile dev shell ready (rustc, node 22, python 3.12, caddy)"
          '';
        };
      }
    ) // {
      nixosModules = {
        eile = eileModule;
        default = eileModule;
      };

      # Ready-to-use NixOS host configuration for Hetzner (x86_64-linux).
      # Deploy with: nixos-rebuild switch --flake .#hetzner --target-host root@<ip>
      nixosConfigurations.hetzner = nixpkgs.lib.nixosSystem {
        system = "x86_64-linux";
        modules = [
          eileModule
          ./nix/hetzner.nix
        ];
      };
    };
}
