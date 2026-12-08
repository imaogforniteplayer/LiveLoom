import { PageHead, Panel } from '../ui.tsx';

const REPO = 'https://github.com/imaogforniteplayer/LiveLoom';

/** Shown on the website wherever the real app would be. The app needs its local server. */
export function RunLocally() {
  return (
    <>
      <PageHead
        title="The Studio runs on your computer"
        intro="This website cannot run the Studio. The Studio needs a small program on your own computer so it can reach OBS, keep your data private and run your overlays. Here is how to start it."
      />
      <div className="grid max-w-3xl gap-4">
        <Panel title="Start LiveLoom">
          <ol className="grid list-decimal gap-2 pl-5 text-sm">
            <li>
              Install{' '}
              <a className="underline" href="https://nodejs.org" target="_blank" rel="noreferrer">
                Node.js
              </a>{' '}
              22 or newer.
            </li>
            <li>
              Download the code from{' '}
              <a className="underline" href={REPO} target="_blank" rel="noreferrer">
                the LiveLoom repository
              </a>{' '}
              (Code, then Download ZIP) and unzip it.
            </li>
            <li>
              Open a terminal in that folder and run <code>npm install</code>, then <code>npm run build</code>
              , then <code>npm start</code>.
            </li>
            <li>
              Open <code>http://127.0.0.1:4317</code> in your browser.
            </li>
          </ol>
        </Panel>
        <Panel title="What to expect">
          <ul className="grid list-disc gap-1 pl-5 text-sm text-muted">
            <li>
              It starts in demo mode. Demo events are always labelled and never mixed with live numbers.
            </li>
            <li>Twitch, OBS, Discord and webhooks are connected from the Integrations page.</li>
            <li>It listens only on your own computer. Do not put it on a public server.</li>
            <li>Nothing is for sale and there are no accounts yet.</li>
          </ul>
        </Panel>
      </div>
    </>
  );
}
