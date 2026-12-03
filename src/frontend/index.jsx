// Byline item + content action: the full report for the page you're on.
import React from 'react';
import ForgeReconciler, { useProductContext } from '@forge/react';
import { PageReport } from './components.jsx';

const App = () => {
  const ctx = useProductContext();
  if (!ctx) return null;
  return <PageReport pageId={ctx.extension?.content?.id} />;
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
