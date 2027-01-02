# Imported explicitly by the NixOS host. No data is placed in the Nix store.
{ config, pkgs, ... }:
{
  systemd.services.eile-adoption = {
    description = "Write the private monthly Eile adoption report";
    after = [ "eile-blobstore.service" ];
    serviceConfig = {
      Type = "oneshot";
      DynamicUser = true;
      StateDirectory = "eile-adoption";
      StateDirectoryMode = "0700";
      UMask = "0077";

      # systemd opens a single snapshot before dropping privileges. The
      # service never joins the sync group or needs access to its directory.
      StandardInput = "file:${config.services.eile.dataDir}/accounts.json";
      StandardOutput = "null";
      StandardError = "journal";
      ExecStart = "${pkgs.python3}/bin/python3 -I -B ${./report.py} rust /var/lib/eile-adoption";

      NoNewPrivileges = true;
      PrivateNetwork = true;
      PrivateDevices = true;
      PrivateTmp = true;
      ProtectSystem = "strict";
      ProtectHome = true;
      ProtectKernelTunables = true;
      ProtectKernelModules = true;
      ProtectControlGroups = true;
      RestrictAddressFamilies = "none";
      LimitCORE = 0;
    };
  };

  systemd.timers.eile-adoption = {
    description = "Capture Eile registrations after the Pacific month ends";
    wantedBy = [ "timers.target" ];
    timerConfig = {
      OnCalendar = "*-*-01 09:15:00 UTC";
      Persistent = true;
    };
  };
}
