"""Provision the Eile realm's account-deletion service client."""
import os
from pathlib import Path

import httpx

issuer = os.getenv("EILE_ISSUER", "http://127.0.0.1:8080/realms/eile").rstrip("/")
base, realm = issuer.rsplit("/realms/", 1)
client_id = "eile-account-deletion"
directory = Path(__file__).resolve().parents[1] / ".dev-secrets"

with httpx.Client(base_url=base, timeout=10) as client:
    token = client.post(
        "/realms/master/protocol/openid-connect/token",
        data={"grant_type": "client_credentials"},
        auth=("eile-bootstrap", (directory / "bootstrap").read_text().strip()),
    ).raise_for_status().json()["access_token"]
    client.headers["Authorization"] = "Bearer " + token
    clients = f"/admin/realms/{realm}/clients"
    existing = client.get(clients, params={"clientId": client_id}).raise_for_status().json()
    config = {
        "clientId": client_id,
        "enabled": True,
        "publicClient": False,
        "standardFlowEnabled": False,
        "directAccessGrantsEnabled": False,
        "serviceAccountsEnabled": True,
        "secret": (directory / "keycloak-client").read_text().strip(),
    }
    if existing:
        client.put(f"{clients}/{existing[0]['id']}", json=config).raise_for_status()
    else:
        client.post(clients, json=config).raise_for_status()
    service = client.get(clients, params={"clientId": client_id}).raise_for_status().json()[0]
    user = client.get(f"{clients}/{service['id']}/service-account-user").raise_for_status().json()
    role_client = client.get(clients, params={"clientId": "realm-management"}).raise_for_status().json()[0]["id"]
    role = client.get(f"{clients}/{role_client}/roles/manage-users").raise_for_status().json()
    client.post(f"/admin/realms/{realm}/users/{user['id']}/role-mappings/clients/{role_client}",
                json=[role]).raise_for_status()
    scopes = client.get(f"/admin/realms/{realm}/client-scopes").raise_for_status().json()
    admin_scope = next((scope for scope in scopes if scope["name"] == "kc-admin-api"), None)
    if admin_scope:
        client.put(f"{clients}/{service['id']}/default-client-scopes/{admin_scope['id']}").raise_for_status()
    bootstrap = client.get("/admin/realms/master/clients", params={"clientId": "eile-bootstrap"}).raise_for_status().json()[0]
    client.delete(f"/admin/realms/master/clients/{bootstrap['id']}").raise_for_status()
print("Configured the Eile realm deletion client and removed the temporary bootstrap client.")
