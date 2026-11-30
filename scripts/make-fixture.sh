#!/usr/bin/env bash
# Builds a small self-made test song: espeak-ng "vocals" over synthesised music.
# Everything is generated here, so the fixture has no copyright (CC0).
# Needs: espeak-ng, ffmpeg. Output: test-results/fixture/song.mp3 and lyrics.txt / truth.json.
set -euo pipefail
out="${1:-test-results/fixture}"
mkdir -p "$out"
cd "$out"

lines=(
  "the morning light is coming home"
  "we sing together all night long"
  "hold on to me and never let go"
)
starts=(2.0 7.5 13.0)
duration=20

: > lyrics.txt
inputs=()
filters=""
for i in "${!lines[@]}"; do
  espeak-ng -v en-us -s 125 -p 55 -a 180 -w "line$i.wav" "${lines[$i]}"
  printf '%s\n' "${lines[$i]}" >> lyrics.txt
  ms=$(awk "BEGIN{print int(${starts[$i]}*1000)}")
  inputs+=(-i "line$i.wav")
  filters+="[$i:a]aresample=44100,adelay=${ms}|${ms},apad=whole_dur=${duration}[v$i];"
done
n=${#lines[@]}
mix=""
for i in $(seq 0 $((n - 1))); do mix+="[v$i]"; done
ffmpeg -y -loglevel error "${inputs[@]}" -filter_complex "${filters}${mix}amix=inputs=$n:normalize=0,atrim=0:${duration}[v]" -map "[v]" -ac 1 vocals.wav

# Music: bass + a slowly changing triad with tremolo, and a hi-hat-like noise tick on every half beat.
ffmpeg -y -loglevel error \
  -f lavfi -i "aevalsrc='0.20*sin(2*PI*(55+27.5*gte(mod(t,8),4))*t)+0.07*sin(2*PI*220*t)*(0.7+0.3*sin(2*PI*3*t))+0.06*sin(2*PI*277.18*t)+0.06*sin(2*PI*329.63*t)|0.20*sin(2*PI*(55+27.5*gte(mod(t,8),4))*t)+0.06*sin(2*PI*220*t)+0.07*sin(2*PI*277.18*t)*(0.7+0.3*sin(2*PI*2*t))+0.06*sin(2*PI*329.63*t)':s=44100:d=${duration}" \
  -f lavfi -i "anoisesrc=d=${duration}:c=white:a=0.25:r=44100,volume='if(lt(mod(t,0.25),0.02),1,0)':eval=frame,highpass=f=6000" \
  -filter_complex "[1:a]pan=stereo|c0=c0|c1=c0[h];[0:a][h]amix=inputs=2:normalize=0[m]" -map "[m]" music.wav

ffmpeg -y -loglevel error -i vocals.wav -i music.wav \
  -filter_complex "[0:a]pan=stereo|c0=c0|c1=c0,volume=1.0[v];[v][1:a]amix=inputs=2:normalize=0,alimiter=limit=0.95[out]" \
  -map "[out]" -ar 44100 -b:a 192k song.mp3

# A copy with ID3 tags, to test tag reading in the app.
ffmpeg -y -loglevel error -i song.mp3 -c copy -id3v2_version 3 -metadata title="Morning Light" -metadata artist="Canta Fixture Band" -metadata album="Fixtures" song-tagged.mp3

# Synced (LRC) version of the lyrics, with the true line starts.
{
  printf '[ar:Canta Fixture Band]\n[ti:Morning Light]\n'
  for i in "${!lines[@]}"; do
    printf '[%s]%s\n' "$(awk "BEGIN{s=${starts[$i]}; printf \"%02d:%05.2f\", int(s/60), s-60*int(s/60)}")" "${lines[$i]}"
  done
} > lyrics.lrc

printf '{"lineStarts": [%s], "lines": %d, "durationS": %d}\n' "$(IFS=,; echo "${starts[*]}")" "$n" "$duration" > truth.json
echo "Wrote $(pwd)/song.mp3"
