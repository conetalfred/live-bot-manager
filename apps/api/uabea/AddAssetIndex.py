from pathlib import Path

p = Path("/src/UABEA-CLI/UABEAvalonia/CommandLineHandler.cs")
s = p.read_text(encoding="utf-8-sig")
if "using System.Text.Json;" not in s:
    s = s.replace("using System.Text.RegularExpressions;", "using System.Text.RegularExpressions;\nusing System.Text.Json;")
needle = '            else if (command == "importdumps")'
if 'command == "assetindex"' not in s:
    s = s.replace(needle, '            else if (command == "assetindex")\n            {\n                ExportAssetIndex(args);\n            }\n' + needle)
marker = "        private static bool isDumped = false;"
method = """        private static void ExportAssetIndex(string[] args)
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
if "private static void ExportAssetIndex(string[] args)" not in s:
    s = s.replace(marker, method + marker)
p.write_text(s, encoding="utf-8")
