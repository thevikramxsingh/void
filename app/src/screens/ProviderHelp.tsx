import { PROVIDERS, MODELS, type ProviderId } from '../lib/providers';

/** The "how do I get this working" steps for the chosen provider. Shared by setup and Settings. */
export function ProviderHelp({ provider }: { provider: ProviderId }) {
  const p = PROVIDERS[provider];
  if (provider === 'ollama') {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return <>
      <ol className="steps">
        <li><a href={p.keyUrl} target="_blank" rel="noreferrer noopener">Download Ollama</a>, install it and open it.</li>
        <li>Open Terminal and type: <code>ollama pull {MODELS.ollama.chat}</code> (about 3 GB, once).</li>
        <li>Still in Terminal, type: <code>launchctl setenv OLLAMA_ORIGINS "{origin}"</code>, then quit Ollama and open it again. This lets only Void talk to it.</li>
      </ol>
      <div className="notice small">Nothing is sent anywhere. Everything runs on this computer. Replies are plainer than the paid options, and Hinglish may be weaker.</div>
    </>;
  }
  return <>
    <ol className="steps">
      <li><a href={p.keyUrl} target="_blank" rel="noreferrer noopener">Open {p.name}'s key page</a> in a new tab.</li>
      <li>Sign in, then press the button that creates a new key.</li>
      <li>Copy the key and paste it below. {p.hint}.</li>
    </ol>
    {provider === 'gemini' && <div className="notice small">Google's free plan is for trying Void only. About 20 replies a day, and Google may use and read what you write. Turning on billing in Google AI Studio removes the training use.</div>}
  </>;
}
