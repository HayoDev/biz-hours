# Releasing biz-hours

Steps 1 to 6 are done once. Step 7 is every release after that. Step 8 is for a failed publish.

You need:

- A GitHub account that can create repositories under `HayoDev`.
- The GitHub CLI (`gh`), signed in.
- An npm account with two-factor authentication turned on.
- Node 26 and the project on your machine.

## 1. Create the repository

Create it empty. Do not add a README or a licence. Do not push yet.

```sh
gh repo create HayoDev/biz-hours --public
```

## 2. Let GitHub Actions open pull requests

The release tool needs this.

1. Open `github.com/HayoDev/biz-hours`.
2. Go to **Settings > Actions > General**.
3. Scroll to **Workflow permissions**.
4. Tick **Allow GitHub Actions to create and approve pull requests**.
5. Click **Save**.

If the box is greyed out, turn it on in the organisation's Actions settings first.

Also set how pull requests are merged. Release notes are built from the commit on `main`, which should be the pull request title.

1. Go to **Settings > General > Pull Requests**.
2. Keep **Allow squash merging** ticked.
3. Set its default commit message to **Pull request title**.
4. Untick **Allow merge commits** and **Allow rebase merging**.

## 3. Push and open the first pull request

Changes reach `main` only through pull requests, so CI checks every one. Do not merge `release-1` into `main` on your machine.

Run this in your local copy. `main` holds only the first commit. The work is on `release-1`.

```sh
git remote add origin git@github.com:HayoDev/biz-hours.git
git push -u origin main
git push -u origin release-1
gh pr create --repo HayoDev/biz-hours --base main --head release-1 \
  --title "feat: opening hours queries, formatting and schema.org conversion" \
  --body "First version of the package."
```

1. Open the pull request. Wait for **CI** to pass.
2. Click **Squash and merge**. Check that the commit message is the pull request title.
3. Open the **Actions** tab. Wait for **CI** and **Release** to finish on `main`.

The **Release** run opens a pull request named like `chore(main): release 0.1.0`. Do not merge it yet.

## 4. Protect `main`

1. Go to **Settings**. In the left sidebar, under **Code, planning, and automation**, click **Rulesets**, then **Rulesets**.
2. Click **New ruleset**, then **New branch ruleset**.
3. Under **Ruleset name**, type `main`.
4. Set **Enforcement status** to **Active**.
5. Under **Target branches**, click **Add a target > Include default branch**.
6. Tick **Require a pull request before merging**. Leave required approvals at 0 if you work alone.
7. Tick **Require status checks to pass before merging**.
8. Click **Add checks**, type `ci`, and select it.
9. Click **Create**.

## 5. Publish the first version by hand

npm only accepts a trusted publisher for a package that already exists. So the first version is published from your machine.

1. Open the release pull request.
2. In the merge box, click **Approve workflows to run**. Wait for `ci` to pass.
3. Merge it.
4. Open the **Actions** tab. The **Release** run creates the tag `v0.1.0`.
5. Its `publish` job **fails**. This is expected the first time.
6. Publish the tag yourself:

```sh
git fetch origin --tags
git switch --detach v0.1.0
npm ci
npm run check
npm login
npm publish --access public --provenance=false
git switch main
git pull
```

`npm run check` builds the package. Do not skip it. It also runs tests in Chromium, so run `npx playwright install chromium` once first.

`npm login` and `npm publish` each ask for your two-factor code.

`--provenance=false` is needed because provenance can only be made on a CI service. Version 0.1.0 has no provenance. Later versions do.

If you submit a new package with `npm stage publish` instead of `npm publish`, npm shows a placeholder version `0.0.0-stage` until you approve the staged version under two-factor authentication. Use `npm stage list` and `npm stage approve <stage-id>`, or the **Staged Packages** tab on `npmjs.com`. The placeholder stays in the version list afterwards.

Check the result:

```sh
npm view biz-hours version
```

## 6. Set the trusted publisher

Do this when your next release is ready, **not** right after step 5.

A new trusted publisher expires unless it publishes successfully within 2 days. So set it up just before you merge the next release pull request.

1. Sign in at `npmjs.com`.
2. Go to **Packages > biz-hours > Settings > Trusted publishing**.
3. Choose **GitHub Actions**.
4. Fill in:
   - **Organization or user:** `HayoDev`
   - **Repository:** `biz-hours`
   - **Workflow filename:** `release.yml`
   - **Environment name:** leave empty
   - **Label:** optional

   All fields are case-sensitive: type `HayoDev` exactly.

5. Under **Allowed actions**, tick **Allow npm publish**. The workflow runs `npm publish` directly, so without it the workflow cannot publish. Leave **Allow npm dist-tag** unticked.
6. Save.
7. Merge the release pull request (step 7).

npm does not check these values when you save. A typo shows up only when publishing.

If it expired, delete it, create it again, and publish within 2 days.

Lock down tokens. npm states that every publishing-access option works with trusted publishers, so you can set this at any time:

1. Go to **Packages > biz-hours > Settings > Publishing access**.
2. Select **Require two-factor authentication and disallow bypass 2fa tokens**.
3. Click **Update Package Settings**.

No npm token is ever stored in GitHub.

## 7. A normal release

1. Merge your changes into `main` through pull requests.
2. The release tool keeps one release pull request up to date. It collects every change since the last release.
3. When you want to release, open that pull request.
4. Click **Approve workflows to run**. Wait for `ci` to pass.
5. Merge it.
6. The **Release** run tags the version and publishes it to npm.

A release pull request appears only for `feat:`, `fix:`, `perf:` and breaking changes. Changes such as `docs:` or `test:` do not cause a release on their own.

Mark a breaking change with `!` in the pull request title, for example `feat!: ...`. A `BREAKING CHANGE:` footer in the pull request description is not read.

Before version 1.0.0:

| Change                     | Example        |
| -------------------------- | -------------- |
| `fix:` or `perf:`          | 0.1.0 to 0.1.1 |
| `feat:` or breaking change | 0.1.0 to 0.2.0 |

## 8. Publish a tag again

Use this when the tag exists but its publish job failed.

Do not use it for `v0.1.0`. You published that version by hand in step 5. Its job stays red, and running it again fails because the version already exists.

First read the failed job's log and fix the cause, for example the trusted publisher settings. Then run the workflow by hand:

1. Go to **Actions > Release**.
2. Click **Run workflow**.
3. Under **Use workflow from**, pick the tag, for example `v0.1.1`.
4. Type the same tag in the **tag** field.
5. Click **Run workflow**.

Or from a terminal:

```sh
gh workflow run release.yml --repo HayoDev/biz-hours --ref v0.1.1 -f tag=v0.1.1
```

Picking the tag in both places makes the provenance point at the released commit.

If the fix was to `release.yml` itself, pick `main` under **Use workflow from** instead.

If the code at the tag is broken, you cannot publish that tag. Fix it on `main` and make a new release.
