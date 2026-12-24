{ self }:
{ config, lib, pkgs, ... }:

let
  cfg = config.services.eile;
  blobstorePkg = self.packages.${pkgs.system}.blobstore;
in
{
  options.services.eile = {
    enable = lib.mkEnableOption "Eile zero-knowledge encrypted sync and partner server";

    domain = lib.mkOption {
      type = lib.types.str;
      default = "5-222-125-108.sslip.io";
      description = "Public HTTPS domain served by Caddy (e.g. <ip-with-dashes>.sslip.io or eile.app).";
    };

    listenAddr = lib.mkOption {
      type = lib.types.str;
      default = "127.0.0.1:8081";
      description = "Local address for eile-blobstore behind Caddy.";
    };

    dataDir = lib.mkOption {
      type = lib.types.str;
      default = "/var/lib/eile-blobstore/data";
      description = "Directory for encrypted chunks, vaults, and accounts.json.";
    };

    webRoot = lib.mkOption {
      type = lib.types.nullOr lib.types.str;
      default = "/var/www/eile/dist";
      description = "Optional static web bundle root served by Caddy (set null for API-only mode with GitHub Pages).";
    };

    envFile = lib.mkOption {
      type = lib.types.str;
      default = "/etc/eile/blobstore.env";
      description = "EnvironmentFile holding RESEND_API_KEY, RESEND_FROM, and optional EILE_CORS_ORIGINS.";
    };

    corsOrigins = lib.mkOption {
      type = lib.types.listOf lib.types.str;
      default = [
        "https://alvinliju.github.io"
        "https://eileapp.github.io"
        "capacitor://localhost"
        "http://localhost"
      ];
      description = "Allowed CORS origins for cross-origin web and mobile clients.";
    };

    requirePaid = lib.mkOption {
      type = lib.types.bool;
      default = false;
      description = "When true, requires a non-free plan for PUT /api/v1/vault.";
    };
  };

  config = lib.mkIf cfg.enable {
    users.users.eile-sync = {
      isSystemUser = true;
      group = "eile-sync";
      home = "/var/lib/eile-blobstore";
      createHome = true;
    };
    users.groups.eile-sync = { };

    systemd.tmpfiles.rules = [
      "d /var/lib/eile-blobstore 0750 eile-sync eile-sync -"
      "d ${cfg.dataDir} 0750 eile-sync eile-sync -"
      "d /var/www/eile/dist 0755 root root -"
      "d /etc/eile 0750 root eile-sync -"
    ];

    systemd.services.eile-blobstore = {
      description = "Eile Zero-Knowledge Encrypted Sync & Blob Store";
      after = [ "network.target" ];
      wantedBy = [ "multi-user.target" ];

      path = [ pkgs.curl ];

      environment = {
        EILE_ENV = "production";
        EILE_BLOB_ADDR = cfg.listenAddr;
        EILE_BLOB_DIR = cfg.dataDir;
        EILE_CORS_ORIGINS = lib.concatStringsSep "," cfg.corsOrigins;
        EILE_REQUIRE_PAID = if cfg.requirePaid then "1" else "0";
      };

      serviceConfig = {
        Type = "simple";
        User = "eile-sync";
        Group = "eile-sync";
        WorkingDirectory = "/var/lib/eile-blobstore";
        EnvironmentFile = "-${cfg.envFile}";
        ExecStart = "${blobstorePkg}/bin/eile-blobstore";
        Restart = "on-failure";
        RestartSec = 2;
        NoNewPrivileges = true;
        ProtectSystem = "strict";
        ProtectHome = true;
        PrivateTmp = true;
        ReadWritePaths = [ "/var/lib/eile-blobstore" ];
      };
    };

    services.caddy = {
      enable = true;
      virtualHosts.${cfg.domain}.extraConfig = ''
        encode zstd gzip

        @api {
            path /api/v1/auth/* /api/v1/vault* /api/v1/account* /api/v1/blobs/*
        }
        handle @api {
            reverse_proxy ${cfg.listenAddr}
        }
        ${lib.optionalString (cfg.webRoot != null) ''
        handle {
            root * ${cfg.webRoot}
            try_files {path} {path}/ /app/index.html
            file_server
        }
        ''}

        header {
            X-Content-Type-Options "nosniff"
            Referrer-Policy "no-referrer"
            X-Frame-Options "DENY"
        }
      '';
    };

    networking.firewall.allowedTCPPorts = [ 80 443 ];
  };
}
