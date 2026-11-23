import type { Song } from '../../song/@x/artist.js';
import type { Song as PlaylistSong } from '../../song/@x/playlist.js';

export interface Artist {
  songs: Song[];
  playlistSongs: PlaylistSong[];
}
