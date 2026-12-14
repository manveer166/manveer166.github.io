# X4 Now Playing

Turns an Xteink X4 e-reader into a now-playing screen and remote for Home Assistant. It shows the track, the artist and dithered album art, and the X4's buttons control playback. It runs alongside the CrossPoint reader instead of replacing it.

**Front buttons, left to right:** previous, play/pause, next, shuffle.
**Side rocker:** volume.
**Power:** press it to fully redraw the screen; hold it for 1 second to go back to the reader.

## Files

- `x4_now_playing.yaml` is a Home Assistant package. It creates `sensor.x4_now_playing`, which follows whichever player is in use: a playing speaker (Sonos and others) first, then a Spotify player that is playing (through HA's Spotify integration), then whichever player was paused most recently.
- `xteink-x4-now-playing.yaml` is the ESPHome firmware. It's built on [vjFaLk/esphome-xteink](https://github.com/vjFaLk/esphome-xteink).

## Set-up

1. **Home Assistant.** Save `x4_now_playing.yaml` as `/config/packages/x4_now_playing.yaml`. Make sure `configuration.yaml` contains `homeassistant: packages: !include_dir_named packages`, then restart Home Assistant.
2. **CrossPoint.** The X4 needs a recent version of CrossPoint. Settings › General should list *SD Card Firmware Update*.
3. **Build the firmware.** Paste the ESPHome file into ESPHome and set `ha_url` to Home Assistant's address on your network. Add these three entries to ESPHome's `secrets.yaml`:
   - `wifi_ssid`
   - `wifi_password`
   - `x4_now_playing_api_key`, a key you generate with `openssl rand -base64 32`

   Then choose Install › Manual download › **OTA format**.
4. **Copy the file** to the X4's SD card. In CrossPoint, open Settings › General › SD Card Firmware Update and pick the file. The X4 restarts into the player.
5. **Adopt the device** in Home Assistant, then turn on *Allow the device to perform Home Assistant actions* in its ESPHome settings. Until you do, the buttons do nothing.

## Things to know

- Each time you want the player, install it from the SD card as in step 4. CrossPoint has no menu option to start the second firmware slot.
- The player returns to the reader after 10 minutes if nothing is playing and no buttons are pressed. The *Keep player open* switch in Home Assistant turns this off.
- Never flash the player over USB, and never use the factory-format download. Either one replaces CrossPoint's bootloader and partition table. The player has no wireless updates, because they would overwrite the reader. To update it, install the new file from the SD card.
- Album art is fetched from Home Assistant over your local network, so the player only works on the same network as Home Assistant.
- It hasn't yet been run on a real X4. If the screen comes up upside down, change `rotation: 270` to `90`.
