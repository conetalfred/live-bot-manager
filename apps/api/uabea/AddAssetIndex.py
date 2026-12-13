from pathlib import Path

p = Path("/src/UABEA-CLI/UABEAvalonia/CommandLineHandler.cs")
s = p.read_text(encoding="utf-8-sig")

if "using System.Text.Json;" not in s:
    s = s.replace("using System.Text.RegularExpressions;", "using System.Text.RegularExpressions;\nusing System.Text.Json;")

command_needle = '            else if (command == "importdumps")'
if 'command == "assetindex"' not in s:
    s = s.replace(command_needle, '            else if (command == "assetindex")\n            {\n                ExportAssetIndex(args);\n            }\n' + command_needle)
if 'command == "exportassetdumps"' not in s:
    s = s.replace(command_needle, '            else if (command == "exportassetdumps")\n            {\n                ExportAssetDumps(args);\n            }\n' + command_needle)

marker = "        private static bool isDumped = false;"
methods = """
        private static void ExportAssetDumps(string[] args)
        {
            if (args.Length < 2)
            {
                Console.Error.WriteLine("Usage: exportassetdumps <serialized-assets-file> [-all]");
                return;
            }

            string file = args[1];
            if (!File.Exists(file))
            {
                Console.Error.WriteLine("Serialized assets file does not exist: " + file);
                return;
            }

            dumpByNames.Clear();
            isDumped = false;
            needSave = false;
            foreach (string flag in GetFlags(args))
            {
                string name = flag.TrimStart('-');
                if (name == "all")
                {
                    dumpByNames.Clear();
                    dumpByNames.Add("all");
                    break;
                }
                if (!string.IsNullOrWhiteSpace(name))
                    dumpByNames.Add(name);
            }
            if (dumpByNames.Count == 0)
                dumpByNames.Add("all");

            if (!PrepareWorkspace(file))
            {
                Console.Error.WriteLine("Failed to prepare SerializedFile workspace.");
                return;
            }

            var items = MakeDataGridItems();
            string directory = Path.GetDirectoryName(Path.GetFullPath(file));
            string prefix = Path.GetFileName(file) + "-";
            int count = Directory.GetFiles(directory, prefix + "*.txt").Length;
            Console.WriteLine("ASSET_DUMP_COUNT=" + count);
            Console.WriteLine("ASSET_OBJECT_COUNT=" + items.Count);
        }

        private static void ExportAssetIndex(string[] args)
        {
            if (args.Length < 3)
            {
                Console.Error.WriteLine("Usage: assetindex <serialized-assets-file> <output.json>");
                return;
            }

            string file = args[1];
            string output = args[2];
            try
            {
                isDumped = true;
                needSave = false;
                dumpByNames.Clear();
                if (!PrepareWorkspace(file))
                    return;

                var items = MakeDataGridItems();
                var rows = new List<object>();
                foreach (var item in items)
                {
                    rows.Add(new
                    {
                        name = item.Name,
                        container = item.Container,
                        type = item.Type,
                        typeId = item.TypeID,
                        fileId = item.FileID,
                        pathId = item.PathID,
                        size = item.Size,
                        modified = item.Modified
                    });
                }

                File.WriteAllText(output, JsonSerializer.Serialize(rows));
                Console.WriteLine("ASSET_INDEX_COUNT=" + rows.Count);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("ASSET_INDEX_ERROR=" + ex.Message);
            }
        }

"""
if 'private static void ExportAssetDumps(string[] args)' not in s or 'private static void ExportAssetIndex(string[] args)' not in s:
    if marker not in s:
        raise SystemExit("No se encontró el punto de inserción de métodos UABEA.")
    s = s.replace(marker, methods + marker)
p.write_text(s, encoding="utf-8")
