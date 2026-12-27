# Make

Runs your [Make](https://www.make.com) scenarios.

## Commands

| Command | What it does |
| --- | --- |
| Run Scenario | Lists the active scenarios of all your teams, starting with the ones you ran last from Beacon. |

- `Return` runs the scenario and says whether Make started it. It does not wait for the scenario to finish.
- `Esc` then goes back to the list.

## Setup

Open **Beacon Settings**, then the settings of Make under **Extensions**. Both values are required:

| Setting | Value |
| --- | --- |
| Address | The start of the address you see in Make, such as `https://eu1.make.com` or `https://us2.make.com`. |
| API token | A token from Make that lets Beacon list and run your scenarios. Beacon sends it only to the address above. |

To create the token, open your profile in Make, then the **API** tab, and add a token with these scopes:

- `organizations:read` and `teams:read`, to find your teams
- `scenarios:read`, to list their scenarios
- `scenarios:run`, to run them

Give the token no other scopes.

## Permissions

| Permission | Why |
| --- | --- |
| Exchange data with the address in its settings | To list your scenarios and run the one you choose. |

## Limits

- Only active scenarios are listed, because Make runs no others, and at most 1,000 for each team.
- Scenarios that need input values cannot be started from Beacon; Make refuses them, and Beacon shows its answer.
- Only the organizations in the zone of the address are listed.
- Each time you open the command, it makes one request to Make, one for each organization, and at least one for each team. Make limits requests per minute, depending on your plan.
