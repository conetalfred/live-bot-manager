FROM mcr.microsoft.com/dotnet/sdk:6.0 AS uabea-build
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*
RUN git clone --depth 1 https://github.com/alexz006/UABEA-CLI.git /tmp/UABEA-CLI
WORKDIR /tmp/UABEA-CLI/UABEAvalonia
RUN dotnet publish UABEAvalonia.csproj -c Release -r linux-x64 --self-contained true -p:UseAppHost=true -p:PublishTrimmed=false -o /opt/uabea

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates libfontconfig1 libfreetype6 libx11-6 libice6 libsm6 \
    libxrender1 libglib2.0-0 libxext6 libxcb1 libxrandr2 libxi6 libxtst6 \
    libstdc++6 zlib1g && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
RUN npm ci --omit=dev
COPY . .
COPY --from=uabea-build /opt/uabea /opt/uabea
RUN chmod +x /opt/uabea/UABEAvalonia
ENV UABEA_CLI_PATH=/opt/uabea/UABEAvalonia
CMD ["npm","run","start","--workspace=@live-bot-manager/api"]
