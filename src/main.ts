import './ui/styles.css';
import { mountRepaginateApp } from './ui/app';
import { mountRepaginateLanding, resolveInitialAppView } from './ui/landing';
import { mountOfflineNotice, registerServiceWorker } from './lib/pwa';

const root = document.getElementById('app');

if (root) {
  let unmountCurrent: (() => void) | null = null;
  let renderSeq = 0;

  const renderRoute = async () => {
    const seq = ++renderSeq;
    if (unmountCurrent) {
      unmountCurrent();
      unmountCurrent = null;
    }

    const decision = resolveInitialAppView(location.pathname, location.search);
    if (decision.replaceUrl) {
      history.replaceState(null, '', decision.replaceUrl);
    }

    if (decision.view === 'app') {
      const cleanup = await mountRepaginateApp(root);
      if (seq === renderSeq) {
        unmountCurrent = cleanup;
      } else {
        cleanup();
      }
      return;
    }

    unmountCurrent = mountRepaginateLanding(root, {
      onNavigateApp: (targetHref) => {
        history.pushState(null, '', targetHref);
        window.scrollTo(0, 0);
        void renderRoute();
      },
    });
  };

  window.addEventListener('popstate', () => {
    void renderRoute();
  });

  void renderRoute();
  mountOfflineNotice();
  void registerServiceWorker();
}
