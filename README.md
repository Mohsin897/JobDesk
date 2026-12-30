# Job Desk

A job portal that runs on your computer. It finds remote-from-India .NET roles, tracks your applications, and works with a tool that fills in and submits the forms.

**Stack:** ASP.NET Core 10 minimal API, React 19 with TypeScript and Vite, Playwright.

## Online version

https://mohsin897.github.io/JobDesk/

GitHub Actions runs the job search every day and publishes the site for free. This repo and that site are public, but your statuses, notes and added jobs are saved only in your own browser. To use auto-apply with it, download `queue.json` into `auto-apply`, run the tool, then load `results.json` on the site.

To change which companies it watches, edit `sources` in `site-data/jobdesk.json`. To search right away, open the Actions tab, choose "Find jobs and publish" and press "Run workflow".

## Run it on your computer

You need the [.NET 10 SDK](https://dotnet.microsoft.com/download).

```
dotnet run --project src/JobDesk.Api
```

Open http://localhost:5199. The built portal is included, so you don't need Node.js for this step. In Visual Studio, open `JobDesk.slnx` and press F5.

The bot searches when the app starts, then every 24 hours while it stays running. If the app was closed when a search was due, it searches at the next start.

## Auto-apply

You need Node.js 20.19 or newer, and Google Chrome. Set it up once:

1. In `auto-apply`, run `npm install`.
2. Put your resume there as `resume.pdf`.
3. Fill in `profile.json`. Under `answers`, `match` is text to look for in a question and `answer` is what to enter. For dropdowns and radio buttons, the answer must equal the option's text. Blank answers are never used.

Then, with the portal running, queue some roles and run one of these in `auto-apply`:

- `npm run review`: fills each form, then you check it and press Submit. Start with this.
- `npm run auto`: also submits, but only when every required question it can see is answered and there is no human check.

Submitted roles move to Applied by themselves.

It works on Lever, Ashby, Workable, Greenhouse and JazzHR forms. It never guesses an answer, solves a CAPTCHA, ticks a consent box or answers questions on gender, race or disability. Those are left to you. It doesn't apply on LinkedIn, Naukri, Indeed, Workday or Oracle sites.

## Change the search

- **Companies:** add or remove them at the bottom of the portal. Paste a careers link from Lever, Ashby or Greenhouse. The bot can only find roles at companies on this list, and it can't tell where a company is based.
- **Rules:** which roles count, the skills it looks for and the fit score are in `src/JobDesk.Api/JobMatcher.cs`.
- **How often:** `JobFinder:HoursBetweenRuns` in `appsettings.json`.

## Work on the code

Run the API as above, then in another terminal:

```
cd web
npm install
npm run dev
```

Open http://localhost:5173. `npm run build` updates the copy that the API serves.

| Path | What's there |
| --- | --- |
| `src/JobDesk.Api/Program.cs` | API endpoints |
| `src/JobDesk.Api/JobFinder.cs` | The scheduled bot |
| `src/JobDesk.Api/JobBoards.cs` | Lever, Ashby and Greenhouse feeds |
| `src/JobDesk.Api/JobMatcher.cs` | Search rules and scoring |
| `src/JobDesk.Api/JobStore.cs` | Storage |
| `src/JobDesk.Api/seed.json` | The 12 starting roles |
| `web/src` | React portal |
| `auto-apply` | Form filler |

Your data is saved in `src/JobDesk.Api/data/jobdesk.json`. Delete that file to start again from the 12 roles.

There is no sign-in, so the app only accepts connections from your own computer. Add authentication before you host it anywhere.
