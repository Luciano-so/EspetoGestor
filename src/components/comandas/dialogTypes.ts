/** Retornos comuns das janelas da comanda: sucesso (com mensagem), erro e fechar. */
export interface DialogCallbacks {
  onDone: (message: string) => void;
  onError: (message: string) => void;
  onClose: () => void;
}
