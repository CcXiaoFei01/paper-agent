Set shell = CreateObject("WScript.Shell")
projectDir = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
legacyPath = Chr(34) & projectDir & "\launch-paper-agent.vbs" & Chr(34)
shell.Run legacyPath, 0, False
