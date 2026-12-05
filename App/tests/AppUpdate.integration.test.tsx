import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AppUpdateProvider } from '../src/lib/AppUpdateContext';
import { AppUpdateBanner, AppUpdateSettings } from '../src/components/AppUpdateNotice';
import { UPDATE_ENABLED_KEY, UPDATE_CACHE_KEY, RELEASE_PAGE } from '../src/lib/AppUpdate';
import packageJson from '../package.json';
const mock = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core',()=>({invoke:mock.invoke}));
const info={currentVersion:packageJson.version,latestVersion:'99.0.0',updateAvailable:true,releaseUrl:RELEASE_PAGE};
function mount(strict=false) {
  const app=<AppUpdateProvider><span>App content</span><AppUpdateBanner/><AppUpdateSettings/></AppUpdateProvider>;
  render(strict?<StrictMode>{app}</StrictMode>:app);
}
beforeEach(()=>{localStorage.clear();mock.invoke.mockReset();mock.invoke.mockImplementation(async(command)=>command==='check_app_update'?info:undefined);});
afterEach(async()=>{cleanup();await act(async()=>{await Promise.resolve();});});
it('notifies for a newer release and opens it only on user action',async()=>{
  mount();await screen.findByText('Version 99.0.0 is available.',{selector:'strong'});
  expect(mock.invoke).not.toHaveBeenCalledWith('open_app_release');
  fireEvent.click(screen.getAllByRole('button',{name:'View release'})[0]);
  await waitFor(()=>expect(mock.invoke).toHaveBeenCalledWith('open_app_release'));
  fireEvent.click(screen.getByRole('button',{name:'Dismiss update notification'}));
  expect(screen.queryByRole('button',{name:'Dismiss update notification'})).toBeNull();
});
it('uses a fresh cache but lets Check now request a new result',async()=>{
  localStorage.setItem(UPDATE_CACHE_KEY,JSON.stringify({fetchedAt:Date.now(),info}));mount();
  expect(mock.invoke).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Check now'}));
  await waitFor(()=>expect(mock.invoke).toHaveBeenCalledWith('check_app_update'));
  await waitFor(()=>expect(screen.getByRole('button',{name:'Check now'})).toBeTruthy());
});
it('an unavailable update server never blocks the rest of the app',async()=>{
  mock.invoke.mockRejectedValue(new Error('offline'));mount();
  expect(screen.getByText('App content')).toBeTruthy();
  expect((await screen.findByRole('alert')).textContent).toContain('Check your connection');
  expect(screen.queryByRole('button',{name:'Dismiss update notification'})).toBeNull();
});
it('automatic checks can be disabled while manual checks remain available',async()=>{
  localStorage.setItem(UPDATE_ENABLED_KEY,'false');mount();
  expect(mock.invoke).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Check now'}));
  await waitFor(()=>expect(mock.invoke).toHaveBeenCalledWith('check_app_update'));
  await waitFor(()=>expect(screen.getByRole('button',{name:'Check now'})).toBeTruthy());
  expect(screen.queryByRole('button',{name:'Dismiss update notification'})).toBeNull();
});
it('strict-mode mounting shares one in-flight version request',async()=>{
  let finish!:(value:unknown)=>void;mock.invoke.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  mount(true);await waitFor(()=>expect(finish).toBeTypeOf('function'));
  expect(mock.invoke).toHaveBeenCalledTimes(1);
  await act(async()=>finish(info));
  expect(screen.getByRole('button',{name:'Dismiss update notification'})).toBeTruthy();
});
