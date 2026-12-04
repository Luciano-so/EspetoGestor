import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportError } from '../../lib/errorReporter';
import { Button } from './Button';

interface Props { children: ReactNode }
interface State { failed: boolean }

/** Evita tela em branco: mostra uma mensagem, permite tentar de novo e registra o erro. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    reportError(error, `ErrorBoundary: ${info.componentStack?.split('\n')[1]?.trim() ?? ''}`);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="mx-auto max-w-md rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 p-6 text-center space-y-3">
        <p className="font-semibold text-red-800 dark:text-red-300">Algo deu errado nesta tela.</p>
        <p className="text-sm text-red-700 dark:text-red-400">O erro foi registrado. Tente novamente; se continuar, recarregue a página.</p>
        <div className="flex justify-center gap-2">
          <Button variant="outline" onClick={() => this.setState({ failed: false })}>Tentar de novo</Button>
          <Button onClick={() => window.location.reload()}>Recarregar</Button>
        </div>
      </div>
    );
  }
}
