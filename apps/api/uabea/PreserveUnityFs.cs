using AssetsTools.NET;
using LZ4ps;
using System;
using System.IO;

namespace UABEAvalonia
{
    internal static class PreserveUnityFs
    {
        // UABEA's Pack(None) clears the 0x40 flag on uncompressed blocks.
        // Restore it before writing the metadata so the rebuilt block table
        // retains the original UnityFS layout and compressed metadata length.
        public static void RestoreUncompressedBlockFlags(string path)
        {
            byte[] packedBytes = File.ReadAllBytes(path);

            using MemoryStream inputStream = new MemoryStream(packedBytes, false);
            using AssetsFileReader reader = new AssetsFileReader(inputStream);
            AssetBundleFile bundle = new AssetBundleFile();
            bundle.Read(reader);

            AssetBundleBlockInfo[] blocks = bundle.BlockAndDirInfo.BlockInfos;
            if (blocks == null || blocks.Length == 0)
                throw new InvalidDataException("UnityFS has no data blocks.");

            long dataOffset = bundle.Header.GetFileDataOffset();
            long dataLength = 0;
            foreach (AssetBundleBlockInfo block in blocks)
            {
                if (block.GetCompressionType() != 0)
                    throw new InvalidDataException("Expected uncompressed UnityFS data blocks after Pack(None).");

                block.Flags = (ushort)(block.Flags | 0x40);
                dataLength += block.CompressedSize;
            }

            if (dataOffset < 0 || dataLength < 0 || dataOffset + dataLength > packedBytes.LongLength)
                throw new InvalidDataException("UnityFS data block range is outside the rebuilt bundle.");

            byte[] data = new byte[checked((int)dataLength)];
            Buffer.BlockCopy(packedBytes, checked((int)dataOffset), data, 0, data.Length);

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

            byte[] compressedInfo = LZ4Codec.Encode32HC(infoBytes, 0, infoBytes.Length);
            AssetBundleHeader header = bundle.Header;
            header.FileStreamHeader.CompressedSize = (uint)compressedInfo.Length;
            header.FileStreamHeader.DecompressedSize = (uint)infoBytes.Length;
            header.FileStreamHeader.Flags =
                (header.FileStreamHeader.Flags & ~AssetBundleFSHeaderFlags.CompressionMask) |
                AssetBundleFSHeaderFlags.LZ4HCCompressed;
            header.FileStreamHeader.Flags &= ~AssetBundleFSHeaderFlags.BlockAndDirAtEnd;

            long newDataOffset = header.GetFileDataOffset();
            header.FileStreamHeader.TotalFileSize = newDataOffset + data.LongLength;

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

                if (writer.Position != header.FileStreamHeader.TotalFileSize)
                    throw new InvalidDataException("Rebuilt UnityFS size does not match its header.");
            }
        }
    }
}