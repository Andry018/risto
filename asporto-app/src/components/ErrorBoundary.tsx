import { Component, type ReactNode, type ErrorInfo } from 'react';
import { btnOro } from './sala/ui';

interface Props { children: ReactNode; }
interface State { hasError: boolean; error?: Error; }

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh bg-charcoal text-white flex flex-col items-center justify-center gap-4 p-8 text-center">
          <h1 className="text-[26px] font-bold leading-tight">Qualcosa si è bloccato</h1>
          <p className="max-w-md text-base text-gray-300">Ricarica la pagina. Quello che avevi già salvato c'è ancora.</p>
          <button onClick={() => window.location.reload()} className={`${btnOro} h-14 px-8 text-lg`}>Ricarica</button>
        </div>
      );
    }
    return this.props.children;
  }
}
