import { useState } from 'react';

interface AppGenLandingProps {
  onStart: (prompt?: string) => void;
}

/** L'accueil de l'édition communautaire d'iCode : une demande, et l'atelier s'ouvre. */
export function AppGenLanding({ onStart }: AppGenLandingProps) {
  const [prompt, setPrompt] = useState('');
  const french = typeof navigator !== 'undefined' && navigator.language.startsWith('fr');
  return (
    <main className="min-h-screen flex items-center justify-center px-5">
      <form
        className="w-full max-w-xl space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          onStart(prompt.trim() || undefined);
        }}
      >
        <h1 className="text-3xl font-semibold">iCode</h1>
        <label className="block text-sm" htmlFor="icode-prompt">
          {french ? 'Décrivez ce que vous voulez construire' : 'Describe what you want to build'}
        </label>
        <textarea id="icode-prompt" className="w-full min-h-32" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        <button type="submit" className="inner-button">
          {french ? 'Ouvrir l’atelier' : 'Open the workshop'}
        </button>
      </form>
    </main>
  );
}

export default AppGenLanding;
