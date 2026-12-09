import { useEffect, useState } from 'react';
import { hasMaiaModel } from '../engine/assets';
import { MaiaProvider } from './maia';
import type { HumanMove } from './style';

export interface HumanPrediction {
  moves: HumanMove[];
  ms: number;
}

export function usePrediction(
  fen: string | undefined,
  rating: number,
  history: string[],
  active: boolean,
) {
  const [provider, setProvider] = useState<MaiaProvider>();
  const [installed, setInstalled] = useState<boolean>();
  const [prediction, setPrediction] = useState<{ key: string; result: HumanPrediction }>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const historyKey = history.slice(-8).join('\n');
  const key = JSON.stringify([fen, rating, historyKey]);
  useEffect(() => {
    if (!active) {
      setProvider(undefined);
      setPrediction(undefined);
      return;
    }
    let live = true;
    let instance: MaiaProvider | undefined;
    let checkGeneration = 0;
    const check = () => {
      const ticket = ++checkGeneration;
      instance?.dispose();
      instance = undefined;
      setPrediction(undefined);
      setProvider(undefined);
      void hasMaiaModel()
        .then((available) => {
          if (!live || ticket !== checkGeneration) return;
          setInstalled(available);
          instance = available ? new MaiaProvider() : undefined;
          setProvider(instance);
          setError('');
        })
        .catch((e: Error) => {
          if (live && ticket === checkGeneration) setError(e.message);
        });
    };
    check();
    window.addEventListener('aca-assets', check);
    return () => {
      live = false;
      instance?.dispose();
      window.removeEventListener('aca-assets', check);
    };
  }, [active, retry]);
  useEffect(() => {
    if (!active || !provider || !installed || !fen) return;
    let live = true;
    setPrediction(undefined);
    setError('');
    const timer = setTimeout(() => {
      void provider
        .predict(fen, rating, historyKey ? historyKey.split('\n') : [fen])
        .then((result) => {
          if (live) setPrediction({ key, result });
        })
        .catch((e: Error) => {
          if (live && e.name !== 'AbortError') setError(e.message);
        });
    }, 150);
    return () => {
      live = false;
      provider.stop();
      clearTimeout(timer);
    };
  }, [provider, active, installed, fen, rating, historyKey, key]);
  return {
    result: active && prediction?.key === key ? prediction.result : undefined,
    error: active ? error : '',
    installed,
    retry: () => {
      setProvider(undefined);
      setPrediction(undefined);
      setRetry((n) => n + 1);
    },
  };
}
