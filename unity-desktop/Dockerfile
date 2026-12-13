FROM mcr.microsoft.com/dotnet/runtime:6.0

ENV DEBIAN_FRONTEND=noninteractive \
    DISPLAY=:0 \
    XDG_RUNTIME_DIR=/tmp/runtime-root

RUN apt-get update && apt-get install -y --no-install-recommends \
    xfce4 xfce4-terminal dbus-x11 xvfb x11vnc \
    novnc websockify nginx apache2-utils supervisor gettext-base \
    curl unzip ca-certificates libice6 libsm6 libfontconfig1 libgdiplus \
    libx11-6 libxext6 libxrender1 libgl1 libgtk-3-0 libnss3 \
    libasound2 libxkbcommon0 libxrandr2 libxi6 libxtst6 \
    fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

RUN mkdir -p /opt/uabea /workspace /var/log/supervisor /tmp/runtime-root \
    && curl -fsSL https://nightly.link/nesrak1/UABEA/workflows/dotnet-ubuntu/master/uabea-ubuntu.zip -o /tmp/uabea.zip \
    && unzip -q /tmp/uabea.zip -d /opt/uabea \
    && rm /tmp/uabea.zip \
    && test -n "$(find /opt/uabea -type f -name 'UABEAvalonia.dll' -print -quit)"

COPY supervisord.conf /etc/supervisor/conf.d/unity-desktop.conf
COPY nginx.conf.template /etc/nginx/templates/unity-desktop.conf.template
COPY entrypoint.sh /usr/local/bin/unity-desktop-entrypoint
COPY launch-uabea.sh /usr/local/bin/launch-uabea
RUN chmod +x /usr/local/bin/unity-desktop-entrypoint /usr/local/bin/launch-uabea

EXPOSE 8080
VOLUME ["/workspace"]
ENTRYPOINT ["/usr/local/bin/unity-desktop-entrypoint"]
