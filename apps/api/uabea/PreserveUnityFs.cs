using AssetsTools.NET;
using LZ4ps;
using System;
using System.IO;
using System.Security.Cryptography;

namespace UABEAvalonia
{
    internal static class PreserveUnityFs
    {
        private const int MaxPaddingBytes = 8 * 1024 * 1024;

        private static byte[] PackCandidate(
            AssetBundleFile bundle,
            byte[] baseData,
            byte[] padding,
            int paddingLength,
            AssetBundleCompressionType compressionType)
        {
            byte[] candidateData = new byte[checked(baseData.Length + paddingLength)];
            Buffer.BlockCopy(baseData, 0, candidateData, 0, baseData.Length);
            if (paddingLength > 0)
                Buffer.BlockCopy(padding, 0, candidateData, baseData.Length, paddingLength);

            using MemoryStream dataStream = new MemoryStream(candidateData, false);
            using AssetsFileReader dataReader = new AssetsFileReader(dataStream);
            bundle.DataReader = dataReader;

            using MemoryStream packedStream = new MemoryStream();
            using AssetsFileWriter packedWriter = new AssetsFileWriter(packedStream);
            bundle.Pack(bundle.Reader, packedWriter, compressionType, true);
            return packedStream.ToArray();
        }

        private static void RecordBestSize(long candidateSize, long targetSize, ref long bestSize, ref long bestDifference)
        {
            long difference = Math.Abs(candidateSize - targetSize);
            if (bestSize < 0 || difference < bestDifference)
            {
                bestSize = candidateSize;
                bestDifference = difference;
            }
        }

        private static byte[] TryPackAtExactSize(
            AssetBundleFile bundle,
            byte[] baseData,
            byte[] padding,
            AssetBundleCompressionType compressionType,
            long targetSize,
            ref long bestSize,
            ref long bestDifference)
        {
            byte[] baseline = PackCandidate(bundle, baseData, padding, 0, compressionType);
            RecordBestSize(baseline.LongLength, targetSize, ref bestSize, ref bestDifference);
            if (baseline.LongLength == targetSize)
                return baseline;
            if (baseline.LongLength > targetSize)
                return null;

            int maxPadding = (int)Math.Min(MaxPaddingBytes, Math.Max(1024L, targetSize));
            byte[] upper = PackCandidate(bundle, baseData, padding, maxPadding, compressionType);
            RecordBestSize(upper.LongLength, targetSize, ref bestSize, ref bestDifference);
            if (upper.LongLength == targetSize)
                return upper;
            if (upper.LongLength < targetSize)
                return null;

            int low = 1;
            int high = maxPadding;
            while (low <= high)
            {
                int middle = low + ((high - low) / 2);
                byte[] candidate = PackCandidate(bundle, baseData, padding, middle, compressionType);
                RecordBestSize(candidate.LongLength, targetSize, ref bestSize, ref bestDifference);
                if (candidate.LongLength == targetSize)
                    return candidate;
                if (candidate.LongLength < targetSize)
                    low = middle + 1;
                else
                    high = middle - 1;
            }

            int center = Math.Max(0, Math.Min(maxPadding, low));
            int scanStart = Math.Max(0, center - 24);
            int scanEnd = Math.Min(maxPadding, center + 24);
            for (int paddingLength = scanStart; paddingLength <= scanEnd; paddingLength++)
            {
                byte[] candidate = PackCandidate(bundle, baseData, padding, paddingLength, compressionType);
                RecordBestSize(candidate.LongLength, targetSize, ref bestSize, ref bestDifference);
                if (candidate.LongLength == targetSize)
                    return candidate;
            }

            return null;
        }

        // Rebuilds UnityFS using supported compression modes and, when needed,
        // adds opaque bytes only after all directory entries. These bytes are
        // not referenced by any asset; every submitted dump is re-exported
        // separately by the API after this method returns.
        public static void RepackUnityFsToExactSize(string path, long targetFileSize)
        {
            if (targetFileSize <= 0)
                throw new InvalidDataException("The original UnityFS file size is invalid.");

            using FileStream packedFile = File.OpenRead(path);
            using AssetsFileReader packedReader = new AssetsFileReader(packedFile);
            AssetBundleFile packedBundle = new AssetBundleFile();
            packedBundle.Read(packedReader);
            AssetBundleCompressionType preferredCompression = (AssetBundleCompressionType)packedBundle.Header.GetCompressionType();

            using MemoryStream unpackedStream = new MemoryStream();
            using (AssetsFileWriter unpackedWriter = new AssetsFileWriter(unpackedStream))
                packedBundle.Unpack(unpackedWriter);

            unpackedStream.Position = 0;
            using AssetsFileReader rawReader = new AssetsFileReader(unpackedStream);
            AssetBundleFile rawBundle = new AssetBundleFile();
            rawBundle.Read(rawReader);

            Stream rawDataStream = rawBundle.DataReader.BaseStream;
            rawDataStream.Position = 0;
            using MemoryStream rawDataBuffer = new MemoryStream();
            rawDataStream.CopyTo(rawDataBuffer);
            byte[] baseData = rawDataBuffer.ToArray();

            int maxPadding = (int)Math.Min(MaxPaddingBytes, Math.Max(1024L, targetFileSize));
            byte[] padding = new byte[maxPadding];
            RandomNumberGenerator.Fill(padding);

            AssetBundleCompressionType[] compressionCandidates;
            if (preferredCompression == AssetBundleCompressionType.LZMA)
                compressionCandidates = new[] { AssetBundleCompressionType.LZMA, AssetBundleCompressionType.LZ4, AssetBundleCompressionType.None };
            else if (preferredCompression == AssetBundleCompressionType.LZ4)
                compressionCandidates = new[] { AssetBundleCompressionType.LZ4, AssetBundleCompressionType.LZMA, AssetBundleCompressionType.None };
            else
                compressionCandidates = new[] { AssetBundleCompressionType.None, AssetBundleCompressionType.LZ4, AssetBundleCompressionType.LZMA };

            long bestSize = -1;
            long bestDifference = long.MaxValue;
            foreach (AssetBundleCompressionType compressionType in compressionCandidates)
            {
                byte[] exact = TryPackAtExactSize(
                    rawBundle, baseData, padding, compressionType,
                    targetFileSize, ref bestSize, ref bestDifference);
                if (exact == null)
                    continue;

                File.WriteAllBytes(path, exact);
                if (new FileInfo(path).Length != targetFileSize)
                    throw new InvalidDataException("The rebuilt UnityFS file did not retain the requested byte size.");
                return;
            }

            throw new InvalidDataException(
                "No safe UnityFS recompression matched the original size of " +
                targetFileSize + " bytes. The closest rebuilt size was " +
                bestSize + " bytes. No referenced asset data was truncated.");
        }

        // Preserve the original UnityFS header layout and declared total size.
        // Any required fill is added only beyond every directory entry, as
        // unreferenced tail bytes inside the final uncompressed data block.
        public static void RestoreUncompressedBlockFlags(string path, long targetFileSize, uint originalHeaderFlags)
        {
            if (targetFileSize <= 0)
                throw new InvalidDataException("The original UnityFS file size is invalid.");

            byte[] packedBytes = File.ReadAllBytes(path);
            using MemoryStream inputStream = new MemoryStream(packedBytes, false);
            using AssetsFileReader reader = new AssetsFileReader(inputStream);
            AssetBundleFile bundle = new AssetBundleFile();
            bundle.Read(reader);

            AssetBundleBlockInfo[] blocks = bundle.BlockAndDirInfo.BlockInfos;
            if (blocks == null || blocks.Length == 0)
                throw new InvalidDataException("UnityFS has no data blocks.");

            long sourceDataLength = 0;
            foreach (AssetBundleBlockInfo block in blocks)
            {
                if (block.GetCompressionType() != 0 || block.CompressedSize != block.DecompressedSize)
                    throw new InvalidDataException("Expected uncompressed UnityFS data blocks after Pack(None).");
                sourceDataLength += block.CompressedSize;
            }

            long referencedEnd = 0;
            foreach (AssetBundleDirectoryInfo entry in bundle.BlockAndDirInfo.DirectoryInfos)
            {
                if (entry.Offset < 0 || entry.DecompressedSize < 0)
                    throw new InvalidDataException("UnityFS contains an invalid directory range.");
                referencedEnd = Math.Max(referencedEnd, checked(entry.Offset + entry.DecompressedSize));
            }
            if (referencedEnd > sourceDataLength)
                throw new InvalidDataException("A UnityFS directory entry extends beyond its data blocks.");

            long originalLastBlockSize = blocks[blocks.Length - 1].DecompressedSize;
            long originalDataOffset = bundle.Header.GetFileDataOffset();
            AssetBundleHeader header = bundle.Header;
            header.FileStreamHeader.Flags =
                (AssetBundleFSHeaderFlags)(originalHeaderFlags &
                ~((uint)AssetBundleFSHeaderFlags.CompressionMask |
                  (uint)AssetBundleFSHeaderFlags.BlockAndDirAtEnd)) |
                AssetBundleFSHeaderFlags.LZ4HCCompressed;

            long padding = 0;
            byte[] compressedInfo = null;
            long dataOffset = 0;
            bool stable = false;

            for (int attempt = 0; attempt < 16; attempt++)
            {
                long finalLastBlockSize = checked(originalLastBlockSize + padding);
                if (finalLastBlockSize > uint.MaxValue)
                    throw new InvalidDataException("The final UnityFS block exceeds the supported size.");

                AssetBundleBlockInfo last = blocks[blocks.Length - 1];
                last.DecompressedSize = (uint)finalLastBlockSize;
                last.CompressedSize = (uint)finalLastBlockSize;

                foreach (AssetBundleBlockInfo block in blocks)
                    block.Flags = (ushort)(block.Flags | 0x40);

                byte[] infoBytes;
                using (MemoryStream infoStream = new MemoryStream())
                {
                    using (AssetsFileWriter infoWriter = new AssetsFileWriter(infoStream))
                    {
                        infoWriter.BigEndian = true;
                        bundle.BlockAndDirInfo.Write(infoWriter);
                    }
                    infoBytes = infoStream.ToArray();
                }

                compressedInfo = LZ4Codec.Encode32HC(infoBytes, 0, infoBytes.Length);
                header.FileStreamHeader.CompressedSize = (uint)compressedInfo.Length;
                header.FileStreamHeader.DecompressedSize = (uint)infoBytes.Length;
                dataOffset = header.GetFileDataOffset();

                long nextPadding = targetFileSize - dataOffset - sourceDataLength;
                if (nextPadding < 0)
                    throw new InvalidDataException("The rebuilt UnityFS is larger than the original; it cannot be safely resized.");
                if (nextPadding > 1024 * 1024)
                    throw new InvalidDataException("The required unreferenced block padding exceeds the safe limit.");

                if (nextPadding == padding)
                {
                    stable = true;
                    break;
                }
                padding = nextPadding;
            }

            if (!stable)
                throw new InvalidDataException("UnityFS metadata size did not stabilize while preserving the original file size.");

            long finalDataLength = checked(sourceDataLength + padding);
            byte[] data = new byte[checked((int)finalDataLength)];
            if (originalDataOffset < 0 || originalDataOffset + sourceDataLength > packedBytes.LongLength)
                throw new InvalidDataException("UnityFS data block range is outside the rebuilt bundle.");

            Buffer.BlockCopy(packedBytes, checked((int)originalDataOffset), data, 0, checked((int)sourceDataLength));

            header.FileStreamHeader.TotalFileSize = checked(dataOffset + finalDataLength);
            using (FileStream outputStream = File.Create(path))
            using (AssetsFileWriter writer = new AssetsFileWriter(outputStream))
            {
                header.Write(writer);
                if (header.Version >= 7)
                    writer.Align16();

                writer.Write(compressedInfo);
                if ((header.FileStreamHeader.Flags & AssetBundleFSHeaderFlags.BlockInfoNeedPaddingAtStart) != 0)
                    writer.Align16();

                writer.Write(data);
                if (writer.Position != targetFileSize || header.FileStreamHeader.TotalFileSize != targetFileSize)
                    throw new InvalidDataException("Rebuilt UnityFS does not match the original byte size.");
            }
        }
    }
}