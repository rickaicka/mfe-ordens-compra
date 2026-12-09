import { describe, expect, it } from 'vitest';
import { hubPermissionGuard } from '@daruix/hub-auth';
import { ORDENS_COMPRA_ROUTES } from './entry.routes';

describe('Rotas federadas de ordens de compra', () => {
  it('abre a listagem completa por padrão, preservando as OCs em aberto', () => {
    expect(ORDENS_COMPRA_ROUTES[0].redirectTo).toBe('todas');
    for (const [path, permission] of [['todas','purchase_order.view'], ['todas/novo','purchase_order.create'], ['todas/:id','purchase_order.view'], ['ordens-compra','opened_order.view']]) {
      const route = ORDENS_COMPRA_ROUTES.find(r => r.path === path);
      expect(route?.data?.['permission']).toBe(permission);
      expect(route?.canActivate).toContain(hubPermissionGuard);
    }
  });
});
