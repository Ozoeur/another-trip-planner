import { Component, type ErrorInfo, type ReactNode } from 'react';

/**
 * Filet de sécurité : en cas de bug, un message clair et deux issues (recharger, sauvegarder ses
 * voyages) au lieu d'un écran blanc. Textes en dur (FR / EN selon le navigateur) : l'i18n peut être en cause.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[App]', error, info.componentStack);
  }

  private backup = () => {
    const data: Record<string, unknown> = {};
    for (const key of ['atp.trips.v1', 'atp.visited.v1', 'atp.current.v1']) {
      try {
        data[key] = JSON.parse(localStorage.getItem(key) ?? 'null');
      } catch {
        data[key] = localStorage.getItem(key);
      }
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'another-trip-planner-secours.json';
    a.click();
  };

  render() {
    if (!this.state.error) return this.props.children;
    const fr = !navigator.language.startsWith('en');
    return (
      <div role="alert" className="flex h-full flex-col items-center justify-center gap-4 px-8 text-center">
        <h1 className="text-[1.5rem] font-bold">{fr ? 'Un problème est survenu' : 'Something went wrong'}</h1>
        <p className="max-w-[360px] text-[0.9375rem] text-label-2">
          {fr
            ? 'L’application a rencontré une erreur. Vos voyages sont toujours enregistrés sur cet appareil.'
            : 'The app ran into an error. Your trips are still saved on this device.'}
        </p>
        <p className="max-w-[360px] font-mono text-[0.75rem] break-all text-label-3">{this.state.error.message}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" className="min-h-[44px] rounded-[10px] bg-primary px-4 font-semibold text-on-primary" onClick={() => location.reload()}>
            {fr ? 'Recharger' : 'Reload'}
          </button>
          <button type="button" className="min-h-[44px] rounded-[10px] border border-separator px-4 font-semibold" onClick={this.backup}>
            {fr ? 'Sauvegarder mes voyages' : 'Back up my trips'}
          </button>
        </div>
      </div>
    );
  }
}
