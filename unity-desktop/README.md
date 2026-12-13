# UNITY DESKTOP — Railway service

This service runs UABEAvalonia inside an XFCE desktop and publishes noVNC through an authenticated HTTPS-friendly web endpoint. VNC and websockify listen only on loopback; Nginx protects the browser and WebSocket routes with HTTP Basic Authentication.

## Create the Railway service

1. Add a **new service from the same GitHub repository**.
2. Set its **Root Directory** to `/unity-desktop` and deploy using its Dockerfile.
3. Add a Railway **Volume** mounted at `/workspace`. This is where working Unity files must be stored.
4. Add variables:
   - `UNITY_DESKTOP_USER`: a username for the desktop login.
   - `UNITY_DESKTOP_PASSWORD`: a unique random password of at least 16 characters.
   - `PORT`: Railway normally injects this automatically; the container defaults to 8080 for local tests.
5. Generate a public domain for this service. Railway terminates HTTPS and forwards WebSocket upgrades to the container port.

## Connect the API service

Set `UNITY_DESKTOP_URL` on the existing API service to the new desktop service's public HTTPS origin, for example `https://your-unity-desktop.up.railway.app`. Do not include a path or credentials. Redeploy the API service.

The authenticated API endpoint `GET /api/v1/unity/desktop` supplies this URL only to signed-in users. The browser then embeds `/vnc.html` inside UNITY WORKSPACE. The desktop prompts for the HTTP Basic Authentication username and password configured above.

## Notes

- UABEAvalonia v8 Linux release runs on .NET 6; this image installs the Linux release and starts it automatically.
- Files in `/workspace` persist only when the Railway volume is attached. Upload/copy files into that directory before editing; the local PC is not mounted.
- The desktop is a single shared session for this first version. Do not use it for simultaneous multi-user editing.
- Keep the desktop service private where possible. If a public domain is required for the iframe, keep the Basic Authentication credentials strong and unique. Never publish raw VNC port 5900 or websockify port 6080.
- This initial container provides the remote desktop and persistent working directory. A dedicated upload/download manager, per-user isolated sessions, and automatic backup/versioning are separate follow-up work.
- UABEA is third-party software; its release and licensing are maintained by its upstream project.
