# Make

Runs your [Make](https://www.make.com) scenarios and shows their output.

## Commands

| Command | What it does |
| --- | --- |
| Run Scenario | Lists the active scenarios of all your teams, starting with the ones you ran last from Beacon. |

- `Return` runs the scenario and lists its output, or says why it failed. `Return` on an output copies all of it.
- If the scenario is still running after a few seconds, press `Return` to check again. This does not run it a second time.
- `Esc` goes back.

### Output

Beacon shows only what a scenario returns. In Make, define the fields under **Scenario inputs and outputs**, then end the scenario with the **Return output** module of the **Scenarios** app and fill them in.

## Setup

Open **Beacon Settings**, then the settings of Make under **Extensions**. Both values are required:

| Setting | Value |
| --- | --- |
| Address | The start of the address you see in Make, such as `https://eu1.make.com` or `https://us2.make.com`. |
| API token | A token from Make that lets Beacon list and run your scenarios. Beacon sends it only to the address above. |

To create the token, open your profile in Make, then the **API** tab, and add a token with these scopes:

- `organizations:read` and `teams:read`, to find your teams
- `scenarios:read`, to list their scenarios and read the output
- `scenarios:run`, to run them

Give the token no other scopes.

## Permissions

| Permission | Why |
| --- | --- |
| Send every kind of request to the address in its settings and below it | To list your scenarios, run the one you choose, and read its output. |

## Limits

- Only active scenarios are listed, because Make runs no others, and at most 1,000 for each team.
- Scenarios that need input values cannot be started from Beacon; Make refuses them, and Beacon shows its answer.
- Only the organizations in the zone of the address are listed.
- Each time you open the command, it makes one request to Make, one for each organization, and at least one for each team. Running a scenario makes up to 20 more while it waits for the output. Make limits requests per minute, depending on your plan.
