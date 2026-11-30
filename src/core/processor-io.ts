// Storage calls used by the processor, kept separate so they are easy to stub in tests.
export { getSong, mutateSong, songFile } from './library';
export { putFile as putSongFile } from './db';
