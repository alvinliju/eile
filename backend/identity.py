"""Keycloak account deletion through its service account."""
import os
from urllib.parse import quote

import httpx


def delete_identity(issuer, subject):
    base, realm = issuer.rsplit("/realms/", 1)
    client_id = os.getenv("EILE_KEYCLOAK_DELETE_CLIENT", "eile-account-deletion")
    secret = os.getenv("EILE_KEYCLOAK_DELETE_SECRET")
    if not secret:
        raise RuntimeError("Account deletion is unavailable until the identity service is configured.")
    try:
        with httpx.Client(timeout=5) as client:
            token = client.post(
                issuer + "/protocol/openid-connect/token",
                data={"grant_type": "client_credentials"},
                auth=(client_id, secret),
            )
            token.raise_for_status()
            response = client.delete(
                f"{base}/admin/realms/{quote(realm, safe='')}/users/{quote(subject, safe='')}",
                headers={"Authorization": "Bearer " + token.json()["access_token"]},
            )
            if response.status_code != 404:
                response.raise_for_status()
    except (httpx.HTTPError, ValueError, KeyError) as error:
        raise RuntimeError("The identity service could not confirm deletion. Try again.") from error
