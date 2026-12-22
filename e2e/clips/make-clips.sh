#!/bin/sh
# Makes the clips in this folder with ffmpeg. Each shows the same four coloured squares as e2e/photos/,
# with a white dot moving across the middle, and is black for the first tenth of a second.
set -e
cd "$(dirname "$0")"

BT709="setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv"
HLG="zscale=transfer=linear:npl=203,format=gbrpf32le,zscale=primaries=bt2020:transfer=arib-std-b67:matrix=bt2020nc:range=limited:npl=203,format=yuv420p10le"
X264="-c:v libx264 -preset veryslow -crf 30"
X265="-c:v libx265 -preset slow -crf 30 -tag:v hvc1"
AAC="-c:a aac -b:a 32k -shortest"
TONE="-f lavfi -i sine=frequency=440:sample_rate=48000"
WHEN_AND_WHERE="-metadata creation_time=2026-06-01T10:00:09Z -metadata com.apple.quicktime.creationdate=2026-06-01T20:00:00+1000 -metadata com.apple.quicktime.location.ISO6709=-33.8568+151.2153+012.000/ -movflags use_metadata_tags"

# clip <file> <width> <height> <frames per second> <seconds> <extra filters> <input and output options>
clip() {
  file=$1; w=$2; h=$3; rate=$4; seconds=$5; after=$6; shift 6
  half="$((w / 2))x$((h / 2)):r=$rate:d=$seconds"
  squares="color=0xd03030:s=$half[a];color=0x30a040:s=$half[b];color=0x3050d0:s=$half[c];color=0xe0c030:s=$half[d];[a][b]hstack[top];[c][d]hstack[bottom];[top][bottom]vstack[squares]"
  dot="color=white:s=16x16:r=$rate:d=$seconds[dot];[squares][dot]overlay=x='mod(n*4,W-w)':y=(H-h)/2:format=rgb[moving]"
  start="color=black:s=${w}x$h:r=$rate:d=$seconds[black];[moving][black]overlay=enable='lt(t,0.1)':format=rgb[picture]"
  ffmpeg -hide_banner -loglevel error -y $TONE -filter_complex "$squares;$dot;$start;[picture]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,$BT709$after[v]" -map "[v]" "$@" "$file"
}

clip upright.tmp.mov 1920 1080 30 2 "" -map 0:a $X264 $AAC $WHEN_AND_WHERE
ffmpeg -hide_banner -loglevel error -y -display_rotation -90 -i upright.tmp.mov -c copy $WHEN_AND_WHERE turned.mov
rm upright.tmp.mov
clip hevc.mov 1280 720 30 2 "" -map 0:a $X265 -x265-params log-level=error $AAC
clip hlg.mov 1280 720 30 2 ",$HLG" -map 0:a $X265 -x265-params log-level=error:colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc $AAC
clip silent.mp4 640 360 30 2 "" $X264 -movflags +faststart
clip sixty.mp4 1280 720 60 2 "" -map 0:a $X264 $AAC
clip vp9.webm 640 360 30 2 "" -map 0:a -c:v libvpx-vp9 -crf 45 -b:v 0 -c:a libopus -b:a 24k -shortest
clip long.mp4 160 90 10 31 "" $X264
clip small.mov 640 360 30 2 "" -map 0:a $X264 $AAC $WHEN_AND_WHERE
