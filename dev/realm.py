"""Generate the local Keycloak realm for the selected frontend origin."""
import json
import os

origin = os.getenv("EILE_ORIGIN", "http://127.0.0.1:5173").rstrip("/")
print(json.dumps({
    "realm": "eile",
    "enabled": True,
    "registrationAllowed": True,
    "sslRequired": "none",
    "loginWithEmailAllowed": True,
    "clients": [{
        "clientId": "eile",
        "enabled": True,
        "publicClient": True,
        "standardFlowEnabled": True,
        "directAccessGrantsEnabled": False,
        "redirectUris": [origin + "/api/v1/auth/callback"],
        "attributes": {
            "pkce.code.challenge.method": "S256",
            "post.logout.redirect.uris": origin + "/app/",
        },
    }],
}))
