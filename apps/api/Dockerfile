FROM alpine/git:latest AS uabea-source
RUN git clone --depth 1 https://github.com/alexz006/UABEA-CLI.git /src/UABEA-CLI \
 && wget -q -O /tmp/classdata.tpk https://raw.githubusercontent.com/nesrak1/UABEA/057e2f6ae67ebc94a38faca9f946f8577162fa99/ReleaseFiles/classdata.tpk \
 && echo '129e1f80f930415db6779fe6089afa75280cb51462bcee812beab6cd81a764c6  /tmp/classdata.tpk' | sha256sum -c - \
 && sed -i \
    -e 's/if (assetBundleCompressionType != AssetBundleCompressionType.None)/if (compType != "")/' \
    -e 's/assetBundleCompressionType, true);/assetBundleCompressionType, false);/' \
    /src/UABEA-CLI/UABEAvalonia/CommandLineHandler.cs \
 && sed -i '/if (flags.Contains("-lz4"))/i\
            if (flags.Contains("-none"))\
                compType = "none";' /src/UABEA-CLI/UABEAvalonia/CommandLineHandler.cs \
 && sed -i 's/^            if (flags.Contains("-lz4"))/            else if (flags.Contains("-lz4"))/' /src/UABEA-CLI/UABEAvalonia/CommandLineHandler.cs

FROM mcr.microsoft.com/dotnet/sdk:6.0 AS uabea-build
COPY --from=uabea-source /src/UABEA-CLI /tmp/UABEA-CLI
COPY apps/api/uabea/PreserveUnityFs.cs /tmp/UABEA-CLI/UABEAvalonia/PreserveUnityFs.cs
WORKDIR /tmp/UABEA-CLI/UABEAvalonia
RUN sed -i \
    -e '/string compType = ""; \/\/ lz4 or lzma/a\            long targetSize = 0; uint originalFlags = 0; foreach (string arg in args) { if (arg.StartsWith("-target-size=")) long.TryParse(arg.Substring(13), out targetSize); if (arg.StartsWith("-original-flags=")) uint.TryParse(arg.Substring(16), out originalFlags); }' \
    -e 's/BatchImportSingleBundle(file, compType);/BatchImportSingleBundle(file, compType, targetSize, originalFlags);/' \
    -e 's/private static void BatchImportSingleBundle(string file, string compType = "")/private static void BatchImportSingleBundle(string file, string compType = "", long targetSize = 0, uint originalFlags = 0)/' \
    -e 's/CompressBundle(file, compType);/CompressBundle(file, compType, targetSize, originalFlags);/' \
    -e 's/private static void CompressBundle(string path, string compType = "lz4"\/\*lzma\*\//private static void CompressBundle(string path, string compType = "lz4"\/\*lzma\*\/, long targetSize = 0, uint originalFlags = 0/' \
    -e '/bundleInst.file.Reader.Close();/a\                if (compType == "none" && targetSize > 0) PreserveUnityFs.RestoreUncompressedBlockFlags(path, targetSize, originalFlags);' \
    CommandLineHandler.cs
RUN rm -f nuget.config && dotnet publish UABEAvalonia.csproj -c Release -r linux-x64 --self-contained true -p:UseAppHost=true -p:PublishTrimmed=false -o /opt/uabea

FROM debian:bookworm-slim AS assetripper-download
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates wget xz-utils \
 && rm -rf /var/lib/apt/lists/*
RUN wget -q -O /tmp/assetripper.tar.xz https://github.com/AssetRipper/AssetRipper/releases/download/2.0.0/AssetRipper_linux_x64.tar.xz \
 && mkdir -p /opt/assetripper \
 && tar -xJf /tmp/assetripper.tar.xz -C /opt/assetripper \
 && chmod +x /opt/assetripper/AssetRipper.GUI.Free \
 && test -x /opt/assetripper/AssetRipper.GUI.Free

FROM mcr.microsoft.com/dotnet/aspnet:11.0-bookworm-slim AS assetripper-runtime

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates zip libicu72 libfontconfig1 libfreetype6 libx11-6 libice6 libsm6 \
    libxrender1 libglib2.0-0 libxext6 libxcb1 libxrandr2 libxi6 libxtst6 \
    libstdc++6 zlib1g xz-utils && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
RUN npm ci --omit=dev
COPY . .
COPY --from=uabea-build /opt/uabea /opt/uabea
COPY --from=assetripper-download /opt/assetripper /opt/assetripper
COPY --from=assetripper-runtime /usr/share/dotnet /usr/share/dotnet
COPY --from=uabea-source /tmp/classdata.tpk /opt/uabea/classdata.tpk
RUN chmod +x /opt/uabea/UABEAvalonia
ENV UABEA_CLI_PATH=/opt/uabea/UABEAvalonia
ENV ASSET_RIPPER_PATH=/opt/assetripper/AssetRipper.GUI.Free
ENV DOTNET_ROOT=/usr/share/dotnet
ENV PATH=/usr/share/dotnet:$PATH
CMD ["npm","run","start","--workspace=@live-bot-manager/api"]
