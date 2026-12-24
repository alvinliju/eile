{ lib, ... }:

# Declarative Hetzner NixOS host using Eile's NixOS module.
# Replace `domain` with your <hetzner-ip>.sslip.io or custom domain,
# and place RESEND_API_KEY + RESEND_FROM in /etc/eile/blobstore.env.
{
  networking.hostName = "eile-hetzner";
  system.stateVersion = "25.05";

  # Standard Hetzner Cloud defaults (overridden by hardware-configuration.nix or disko).
  boot.loader.grub.device = lib.mkDefault "/dev/sda";
  fileSystems."/" = lib.mkDefault {
    device = "/dev/sda1";
    fsType = "ext4";
  };

  services.eile = {
    enable = true;
    domain = "5-222-125-108.sslip.io";
    webRoot = null; # Frontend hosted on https://eileapp.github.io
    corsOrigins = [
      "https://eileapp.github.io"
      "capacitor://localhost"
      "http://localhost"
    ];
    requirePaid = false;
  };
}
