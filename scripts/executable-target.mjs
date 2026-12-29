import { join } from 'node:path';

const systems = { linux: 'linux', darwin: 'macos', win32: 'windows' };
const architectures = ['x64', 'arm64'];

/**
 * Names the executable of this platform and the archive that ships it.
 *
 * @param manifest - The parsed `package.json`; its first `bin` entry names the command.
 * @returns The command, the file name of the executable and that of the archive.
 * @throws When no executable is built for this platform.
 */
export function executableTarget({ version, bin }) {
  const system = systems[process.platform];
  if (!system || !architectures.includes(process.arch)) {
    throw new Error(`No executable is built for ${process.platform}-${process.arch}`);
  }
  const [command] = Object.keys(bin);
  const windows = system === 'windows';
  return {
    command,
    executable: windows ? `${command}.exe` : command,
    archive: `${command}-${version}-${system}-${process.arch}.${windows ? 'zip' : 'tar.gz'}`,
  };
}

/** The `tar` of the system. On Windows it is the one that also reads and writes zip files. */
export const tar =
  process.platform === 'win32' ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
