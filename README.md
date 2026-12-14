# Otake marketplace

The plugins [Otake](https://github.com/igun997/otake) offers under **Settings, Plugin
marketplace**. Every Otake reads this list. A plugin on it was looked at before it was listed,
and updates by itself once it is installed.

Anyone can list a plugin here with a pull request.

## What is listed

| Plugin | What it does |
| --- | --- |
| [Google Drive](plugins/google-drive) | Keeps a Google Drive folder and a workspace folder in step, both ways. |
| [Motion](plugins/motion) | An agent that makes motion videos for social media in any aspect ratio, with a voice-over, and corrects them from your drawings. |

## List your plugin

Your plugin lives in its own public repository on GitHub and has at least one release, made as
[Publishing a plugin](https://github.com/igun997/otake/blob/main/docs/plugins.md#publishing)
describes. Then:

1. Fork this repository and add a folder `plugins/<id>`, where `<id>` is the `id` in your
   `plugin.toml`.
2. Put these files in it:

   ```
   plugins/<id>/
     listing.json         the texts
     icon.png             square, 256 by 256 pixels or larger
     screenshots/
       1-what-it-shows.png
       2-another.png
   ```

3. Open a pull request. The check tells you what is wrong, if anything is. A person then reads
   the listing and the plugin before it is merged.

`listing.json`:

```json
{
  "name": "Google Drive",
  "repository": "igun997/google-drive-otake",
  "description": "Keeps a Google Drive folder and a workspace folder in step, both ways.",
  "about": "A few paragraphs in plain words.\n\nAn empty line starts a new paragraph.",
  "author": "Otake",
  "categories": ["storage", "sync"],
  "homepage": "https://github.com/igun997/google-drive-otake#readme"
}
```

| Key | What it is |
| --- | --- |
| `name` | The name people see. At most 60 characters. |
| `repository` | The repository of the plugin on GitHub, as `owner/name`. |
| `description` | One line that says what it does. At most 200 characters. |
| `about` | Plain text, at most 4000 characters. What it does, what it needs, what to know. Optional. |
| `author` | Who makes it. Optional. |
| `categories` | At most 5 short lower-case words. Optional. |
| `homepage` | An `https` address. Optional. |

Pictures are PNG, JPEG or WebP files of at most 2 MB each. There are at most 8 screenshots,
shown in the order of their file names. Take them in Otake itself, with nothing private in
them.

You do not write a version. The list is built again every day and takes the version from the
newest release of your repository, so a new release shows up by itself.

Check a listing on your own machine with Node 22 or newer:

```sh
node scripts/build.mjs --check
```

## What is looked at before a plugin is listed

- It does what its listing says, and its texts are plain and true.
- It asks for no more than it needs: the hosts it reaches, the folders it is handed, the
  sign-in it uses.
- Its source is in the repository the listing names, and its releases are built from it.
- It runs in Otake's sandbox. A plugin that runs as a program of its own is listed only with a
  good reason.

Otake checks every release again when it installs one: the files match their checksums, the
manifest names the repository and the tag, and the plugin asks for what the person approved.
A release that asks for more waits for a yes.

## A marketplace of your own

A company can keep its own list, also a private one, for plugins that are not for everyone:

1. Make a repository from this one (**Use this template**), public or private, and change
   `marketplace.json` to its name.
2. List your plugins under `plugins/`. In a private marketplace they can live in private
   repositories. For those, add a repository secret `PLUGINS_TOKEN`: a GitHub token that can
   read their releases, so that the list can be built.
3. In Otake, an admin opens **Settings, Plugin marketplace, Marketplaces**, adds the
   repository as `owner/name`, and for a private one pastes a GitHub token that can read the
   marketplace and the plugins it lists. A fine-grained token with read access to the contents
   of those repositories is enough.

Plugins from a marketplace of your own are not reviewed by Otake, and they update when an
admin says so, unless the admin switches automatic updates on for one.

## How Otake reads this

Otake reads `index.json` at the top of the default branch, and the pictures it names. It is
built from the folders under `plugins/` by `scripts/build.mjs`, which the
[List workflow](.github/workflows/build.yml) runs on every merge and once a day. Do not edit
`index.json` by hand.

## License

The scripts are under the MIT license. The texts and pictures of a listing belong to whoever
wrote them.
