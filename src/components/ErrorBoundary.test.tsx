import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import ErrorBoundary from './ErrorBoundary';

it('shows the fallback after a crash and recovers when the reset key changes', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const onError = vi.fn();
  const Page = ({ crash }: { crash: boolean }) => {
    if (crash) throw new Error('boom');
    return <p>page</p>;
  };
  const container = document.createElement('div');
  const root = createRoot(container);
  const show = (path: string, crash: boolean) => act(() => root.render(
    <ErrorBoundary resetKey={path} fallback={<p>failed</p>} onError={onError}><Page crash={crash} /></ErrorBoundary>
  ));

  show('/at', true);
  expect(container.textContent).toBe('failed');
  expect(onError).toHaveBeenCalledOnce();
  show('/at', false);
  expect(container.textContent).toBe('failed');
  show('/fr', false);
  expect(container.textContent).toBe('page');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
