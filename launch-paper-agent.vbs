Set shell = CreateObject("WScript.Shell")
projectDir = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
cmdPath = Chr(34) & projectDir & "\launch-paper-agent.cmd" & Chr(34)
shell.Run cmdPath, 0, False
