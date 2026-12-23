# Install, update and restore Button+ Studio

**[Quickstart for Mac, Windows, Homey and Home Assistant](INSTALLATIE.md)**

[Home Assistant](#home-assistant) · [Homey](#homey) · [Pair a panel](#pair-a-panel) · [Updates](#updates) · [Recovery](#recovery)

## Home Assistant

<a id="via-de-marktplaats"></a>

### Install from the Marketplace

Home Assistant 2026.11 and later support installation through the Marketplace.

1. Open **Settings → Marketplace → Add from link**.
2. Paste this address into **GitHub link** and select **Add**.

   ```text
   https://github.com/matiediep/buttonplus-studio-home-assistant
   ```

3. If prompted, connect your GitHub account and select **Retry**. If asked for a type, choose **Integration**.
4. Select **Button+ Studio → Install → Set up**. Open **Button+ Studio** in the sidebar.

<a id="met-een-zip-bestand"></a>

### Install from a ZIP file

1. Open the [Quickstart](INSTALLATIE.md) and click **Download for Home Assistant**. Extract the ZIP into `custom_components/buttonplus_studio/` inside your Home Assistant configuration folder. You should see `manifest.json` and `www/` directly inside that folder.
2. Restart Home Assistant. Select **Settings → Devices & services → Add integration → Button+ Studio** and enter the local IPv4 address of your Home Assistant instance.

Using Docker or separate networks? Check the [local network ports](../home-assistant-studio/native/README.md#handmatige-installatie).

## Homey

Open the [Homey beta page](https://homey.app/en-us/app/nl.tielemanbeheer.buttonplus.studio/test/), click **Install** and select your Homey. Open **More → Apps → Button+ Studio**.

<a id="paneel-koppelen"></a>

## Pair a panel

- **New panel** — In Button+ Studio on Homey or Home Assistant, choose **Info → Quick Start → Continue in Button+ Studio Desktop**. If Desktop does not open, copy the installation link and choose **Paste USB installation link…** in the USB wizard. The link expires after five minutes.
- **Panel already running Studio firmware** — Connect the panel to your local network and briefly press **CONFIG** twice. Choose **Add panel** in Studio or **Devices → New device → Button+ Studio** in Homey. Enter the panel’s IP address and five-character code. If the device already exists in Homey, choose **Repair**.

Each panel has one direct controller. Pairing a new controller replaces the previous one.

## Updates

| Component | How to update |
| --- | --- |
| Desktop | Open **Settings → App updates → Check now** and select **Update**. For test releases, select **Beta** first. |
| Homey | Click **Install** again on the [Homey beta page](https://homey.app/en-us/app/nl.tielemanbeheer.buttonplus.studio/test/) and select the same Homey. |
| Home Assistant via Marketplace | Open **Settings → Updates** and restart after installation. For betas, first enable the **Pre-release** entity on the Button+ Studio Marketplace device page and turn on its switch. |
| Home Assistant via ZIP | Replace the files in the [same folder](#install-from-a-zip-file) and restart Home Assistant. |
| Panel firmware | In the Studio edition that manages your panel, open **Settings → Firmware**. Select your panel, keep **Bundled firmware** selected and click **Update**. Keep the panel connected until Studio confirms the restart. |

<a id="herstel"></a>

## Recovery

**Restore a design** — Import the JSON file under **Settings → Manage → Backup**. Review the draft and select **Deploy**.

**Restore the entire panel** — Connect the panel with a USB-C data cable. In Desktop, open **Settings → Firmware → Restore firmware**.

- Choose **Restore USB panel backup** and select the folder containing `flash-full.bin` for this exact panel. **This also replaces the firmware, Wi-Fi settings and pairing.**
- Choose **Restore original vendor backup** to return to the original Button+ installation.

Leave the cable connected until the wizard finishes.
