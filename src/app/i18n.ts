/**
 * Interface text. English is the reference; Brazilian Portuguese must have exactly the same keys
 * and placeholders (checked in tests/i18n.test.ts). Adding a language = adding a dictionary.
 */

export type Lang = 'en' | 'pt-BR';
export const LANGS: Lang[] = ['en', 'pt-BR'];

const en = {
  'app.tagline': 'Karaoke from your own songs, on your own device.',
  'app.privacy': 'Your audio never leaves this device.',
  'app.loading': 'Starting…',
  'app.error': 'Something went wrong: {error}',
  'nav.library': 'Library',
  'nav.add': 'Add song',
  'nav.settings': 'Settings',
  'nav.main': 'Main',

  'library.title': 'Your songs',
  'library.empty': 'No songs yet. Add a song file from this device to start.',
  'library.storage': '{used} used on this device, of {quota} available to the app.',
  'library.delete': 'Delete',
  'library.deleteConfirm': 'Delete “{title}” from this device?',
  'library.play': 'Play',
  'library.open': 'Show progress',
  'library.unknownArtist': 'Unknown artist',

  'status.ready': 'Ready',
  'status.processing': 'Processing',
  'status.interrupted': 'Processing stopped',
  'status.failed': 'Processing failed',
  'status.cancelled': 'Processing cancelled',
  'mode.karaoke': 'Karaoke',
  'mode.lyrics-only': 'Lyrics only',

  'stopped.interrupted': 'The page was closed, or the browser ran out of memory, while the vocals were being removed.',
  'stopped.interruptedAgain': 'This has happened {count} times. This device may not have enough memory; lyrics-only mode will work.',
  'stopped.failed': 'Removing the vocals failed: {error}',
  'stopped.cancelled': 'You cancelled the processing.',
  'action.retry': 'Try again',
  'action.lyricsOnly': 'Use lyrics-only mode',
  'action.cancel': 'Cancel',
  'action.backToLibrary': 'Back to the library',
  'action.playNow': 'Play now',

  'add.title': 'Add a song',
  'add.pick': 'Choose a song file',
  'add.drop': 'or drop it anywhere on this page.',
  'add.privacy': 'The song stays on this device. Nothing is uploaded.',
  'add.reading': 'Reading the file…',
  'add.unreadable': 'This file could not be read as audio. Try MP3, M4A, WAV, FLAC or OGG.',
  'add.another': 'Choose another file',
  'field.title': 'Title',
  'field.artist': 'Artist',
  'field.length': 'Length',
  'add.modeKaraoke': 'Canta will remove the vocals on this device.',
  'add.modeLyricsOnly': 'This device cannot remove vocals, so the song will play with the singer’s voice and the lyrics in sync (lyrics-only mode).',
  'add.slowCpu': 'This device has no WebGPU, so removing the vocals takes several minutes and about 2.5 GB of memory.',
  'add.download': 'First, {size} of models are downloaded once and kept on this device.',
  'add.cached': 'The models are already on this device.',
  'add.confirmDownload': 'Download {size} of models now? Use Wi-Fi if you can.',
  'add.startKaraoke': 'Add and remove vocals',
  'add.startLyricsOnly': 'Add song',

  'reason.webgpu-f16': 'Uses the graphics processor (WebGPU) at half precision: the fastest option.',
  'reason.webgpu': 'Uses the graphics processor (WebGPU).',
  'reason.desktop-cpu': 'No WebGPU in this browser: the main processor will be used, which is slow.',
  'reason.phone-no-webgpu': 'This phone’s browser has no WebGPU, and removing vocals without it needs more memory than phones give a web page.',
  'reason.low-memory': 'This device reports too little memory to remove vocals.',
  'reason.chosen-in-settings': 'Chosen in Settings.',

  'process.title': 'Removing the vocals',
  'phase.prepare': 'Preparing the audio',
  'phase.download': 'Downloading the model ({done} of {total})',
  'phase.load': 'Loading the model',
  'phase.run': 'Removing the vocals',
  'phase.encode': 'Compressing',
  'phase.save': 'Saving',
  'process.left': 'About {time} left',
  'process.keepOpen': 'Keep this page open and the screen on until it finishes.',
  'process.done': 'Done. The song is in your library.',

  'player.play': 'Play',
  'player.pause': 'Pause',
  'player.back': 'Back 5 seconds',
  'player.forward': 'Forward 5 seconds',
  'player.position': 'Position in the song',
  'player.guide': 'Guide vocal',
  'player.loading': 'Preparing the audio…',
  'player.lyricsSoon': 'Lyrics arrive in the next version of Canta.',
  'player.lyricsOnlyNote': 'Lyrics-only mode: the original recording plays, with the singer.',
  'player.notFound': 'This song is not in your library.',
  'player.notReady': 'This song is not ready yet.',
  'player.keys': 'Keys: Space plays or pauses, left and right arrows jump 5 seconds.',

  'settings.title': 'Settings',
  'settings.language': 'Language',
  'settings.languageAuto': 'Same as the browser',
  'settings.processing': 'Vocal removal',
  'settings.processingHelp': 'Applies to songs you add from now on.',
  'tier.auto': 'Automatic: {current}',
  'tier.high': 'Best (WebGPU, half precision)',
  'tier.standard': 'Standard (WebGPU)',
  'tier.cpu': 'Main processor only (slow)',
  'tier.lyrics-only': 'Lyrics only (no vocal removal)',
  'settings.device': 'This device',
  'settings.webgpu': 'WebGPU',
  'settings.f16': 'Half precision (shader-f16)',
  'settings.isolated': 'Multi-threaded processing',
  'settings.yes': 'yes',
  'settings.no': 'no',
  'settings.storage': 'Storage',
  'settings.persisted': 'The browser will keep your songs even when it is short of space.',
  'settings.notPersisted': 'The browser may delete your songs when it is short of space.',
  'settings.persist': 'Ask to keep them',
  'settings.deleteModels': 'Delete downloaded models',
  'settings.deleteModelsConfirm': 'Delete all downloaded models from this device? Your songs are kept; models download again when needed.',
  'settings.modelsDeleted': 'Models deleted.',
  'settings.about': 'About',
  'settings.source': 'Source code',
  'settings.bench': 'Device benchmark',
} as const;

export type Key = keyof typeof en;

const ptBR: Record<Key, string> = {
  'app.tagline': 'Karaokê das suas músicas, no seu próprio aparelho.',
  'app.privacy': 'Seu áudio nunca sai deste aparelho.',
  'app.loading': 'Iniciando…',
  'app.error': 'Algo deu errado: {error}',
  'nav.library': 'Biblioteca',
  'nav.add': 'Adicionar música',
  'nav.settings': 'Configurações',
  'nav.main': 'Principal',

  'library.title': 'Suas músicas',
  'library.empty': 'Nenhuma música ainda. Adicione um arquivo de música deste aparelho para começar.',
  'library.storage': '{used} usados neste aparelho, de {quota} disponíveis para o app.',
  'library.delete': 'Apagar',
  'library.deleteConfirm': 'Apagar “{title}” deste aparelho?',
  'library.play': 'Tocar',
  'library.open': 'Ver progresso',
  'library.unknownArtist': 'Artista desconhecido',

  'status.ready': 'Pronta',
  'status.processing': 'Processando',
  'status.interrupted': 'O processamento parou',
  'status.failed': 'O processamento falhou',
  'status.cancelled': 'Processamento cancelado',
  'mode.karaoke': 'Karaokê',
  'mode.lyrics-only': 'Só letra',

  'stopped.interrupted': 'A página foi fechada, ou o navegador ficou sem memória, enquanto a voz era removida.',
  'stopped.interruptedAgain': 'Isso já aconteceu {count} vezes. Este aparelho talvez não tenha memória suficiente; o modo só letra vai funcionar.',
  'stopped.failed': 'Não foi possível remover a voz: {error}',
  'stopped.cancelled': 'Você cancelou o processamento.',
  'action.retry': 'Tentar de novo',
  'action.lyricsOnly': 'Usar o modo só letra',
  'action.cancel': 'Cancelar',
  'action.backToLibrary': 'Voltar para a biblioteca',
  'action.playNow': 'Tocar agora',

  'add.title': 'Adicionar uma música',
  'add.pick': 'Escolher um arquivo de música',
  'add.drop': 'ou solte o arquivo em qualquer lugar desta página.',
  'add.privacy': 'A música fica neste aparelho. Nada é enviado.',
  'add.reading': 'Lendo o arquivo…',
  'add.unreadable': 'Não foi possível ler este arquivo como áudio. Tente MP3, M4A, WAV, FLAC ou OGG.',
  'add.another': 'Escolher outro arquivo',
  'field.title': 'Título',
  'field.artist': 'Artista',
  'field.length': 'Duração',
  'add.modeKaraoke': 'O Canta vai remover a voz neste aparelho.',
  'add.modeLyricsOnly': 'Este aparelho não consegue remover a voz, então a música vai tocar com a voz do cantor e a letra sincronizada (modo só letra).',
  'add.slowCpu': 'Este aparelho não tem WebGPU, então remover a voz leva alguns minutos e usa cerca de 2,5 GB de memória.',
  'add.download': 'Antes, {size} de modelos são baixados uma única vez e guardados neste aparelho.',
  'add.cached': 'Os modelos já estão neste aparelho.',
  'add.confirmDownload': 'Baixar {size} de modelos agora? Use Wi-Fi se puder.',
  'add.startKaraoke': 'Adicionar e remover a voz',
  'add.startLyricsOnly': 'Adicionar música',

  'reason.webgpu-f16': 'Usa o processador gráfico (WebGPU) em meia precisão: a opção mais rápida.',
  'reason.webgpu': 'Usa o processador gráfico (WebGPU).',
  'reason.desktop-cpu': 'Este navegador não tem WebGPU: será usado o processador principal, que é lento.',
  'reason.phone-no-webgpu': 'O navegador deste celular não tem WebGPU, e remover a voz sem ela precisa de mais memória do que os celulares dão a uma página.',
  'reason.low-memory': 'Este aparelho informa ter pouca memória para remover a voz.',
  'reason.chosen-in-settings': 'Escolhido nas Configurações.',

  'process.title': 'Removendo a voz',
  'phase.prepare': 'Preparando o áudio',
  'phase.download': 'Baixando o modelo ({done} de {total})',
  'phase.load': 'Carregando o modelo',
  'phase.run': 'Removendo a voz',
  'phase.encode': 'Comprimindo',
  'phase.save': 'Salvando',
  'process.left': 'Faltam cerca de {time}',
  'process.keepOpen': 'Mantenha esta página aberta e a tela ligada até terminar.',
  'process.done': 'Pronto. A música está na sua biblioteca.',

  'player.play': 'Tocar',
  'player.pause': 'Pausar',
  'player.back': 'Voltar 5 segundos',
  'player.forward': 'Avançar 5 segundos',
  'player.position': 'Posição na música',
  'player.guide': 'Voz guia',
  'player.loading': 'Preparando o áudio…',
  'player.lyricsSoon': 'A letra chega na próxima versão do Canta.',
  'player.lyricsOnlyNote': 'Modo só letra: toca a gravação original, com o cantor.',
  'player.notFound': 'Esta música não está na sua biblioteca.',
  'player.notReady': 'Esta música ainda não está pronta.',
  'player.keys': 'Teclas: Espaço toca ou pausa, as setas para a esquerda e a direita pulam 5 segundos.',

  'settings.title': 'Configurações',
  'settings.language': 'Idioma',
  'settings.languageAuto': 'Igual ao navegador',
  'settings.processing': 'Remoção da voz',
  'settings.processingHelp': 'Vale para as músicas que você adicionar a partir de agora.',
  'tier.auto': 'Automático: {current}',
  'tier.high': 'Melhor (WebGPU, meia precisão)',
  'tier.standard': 'Padrão (WebGPU)',
  'tier.cpu': 'Só o processador principal (lento)',
  'tier.lyrics-only': 'Só letra (sem remover a voz)',
  'settings.device': 'Este aparelho',
  'settings.webgpu': 'WebGPU',
  'settings.f16': 'Meia precisão (shader-f16)',
  'settings.isolated': 'Processamento em várias threads',
  'settings.yes': 'sim',
  'settings.no': 'não',
  'settings.storage': 'Armazenamento',
  'settings.persisted': 'O navegador vai manter suas músicas mesmo com pouco espaço.',
  'settings.notPersisted': 'O navegador pode apagar suas músicas quando faltar espaço.',
  'settings.persist': 'Pedir para manter',
  'settings.deleteModels': 'Apagar modelos baixados',
  'settings.deleteModelsConfirm': 'Apagar todos os modelos baixados deste aparelho? Suas músicas ficam; os modelos são baixados de novo quando precisar.',
  'settings.modelsDeleted': 'Modelos apagados.',
  'settings.about': 'Sobre',
  'settings.source': 'Código-fonte',
  'settings.bench': 'Teste do aparelho',
};

export const DICTIONARIES: Record<Lang, Record<Key, string>> = { en, 'pt-BR': ptBR };

export function detectLang(languages: readonly string[] = typeof navigator !== 'undefined' ? navigator.languages : []): Lang {
  for (const l of languages) {
    if (l.toLowerCase().startsWith('pt')) return 'pt-BR';
    if (l.toLowerCase().startsWith('en')) return 'en';
  }
  return 'en';
}

export function translate(lang: Lang, key: Key, vars?: Record<string, string | number>): string {
  const template = DICTIONARIES[lang][key] ?? en[key];
  return vars ? template.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m)) : template;
}

export function formatBytes(bytes: number, lang: Lang): string {
  const units = ['B', 'kB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  const digits = unit >= 3 ? 1 : 0;
  return `${new Intl.NumberFormat(lang, { maximumFractionDigits: digits }).format(value)} ${units[unit]}`;
}

/** 3:07 */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** "about 2 min 10 s" style durations for time-left estimates. */
export function formatDuration(seconds: number, lang: Lang): string {
  const s = Math.max(1, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  const unit = lang === 'pt-BR' ? 'min' : 'min';
  return rest ? `${m} ${unit} ${rest} s` : `${m} ${unit}`;
}
