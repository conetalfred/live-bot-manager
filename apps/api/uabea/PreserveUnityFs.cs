using AssetsTools.NET;
using LZ4ps;
using System;
using System.IO;

namespace UABEAvalonia
{
    internal static class PreserveUnityFs
    {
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
            long originalDataOffset = bundle.Header.GetFileDataOffset();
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