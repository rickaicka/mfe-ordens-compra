import {provideHttpClient, withRequestsMadeViaParent} from '@angular/common/http';
import { Routes } from '@angular/router';
import { hubPermissionGuard } from '@daruix/hub-auth';
import { PurchaseOrdersService } from '../features/purchase-orders/purchase-orders.service';
import { OpenedBuyOrderService } from '../opened-buy-order.service';

export const ORDENS_COMPRA_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'todas' },
  {
    path: 'todas',
    canActivate: [hubPermissionGuard],
    data: {
      permission: 'purchase_order.view',
      mode: 'list'
    },
    providers: [
      provideHttpClient(withRequestsMadeViaParent()),
      PurchaseOrdersService],
    loadComponent: () => import('../features/purchase-orders/purchase-orders.page').then(m => m.PurchaseOrdersPage)
  },
  {
    path: 'todas/novo',
    canActivate: [hubPermissionGuard],
    data: {
      permission: 'purchase_order.create',
      mode: 'new',
      showPageHeader: false
    },
    providers: [
      provideHttpClient(withRequestsMadeViaParent()),
      PurchaseOrdersService
    ],
    loadComponent: () => import('../features/purchase-orders/purchase-orders.page').then(m => m.PurchaseOrdersPage)
  },
  {
    path: 'todas/:id',
    canActivate: [hubPermissionGuard],
    data: {
      permission: 'purchase_order.view',
      mode: 'detail',
      showPageHeader: false
    },
    providers: [
      provideHttpClient(withRequestsMadeViaParent()),
      PurchaseOrdersService]
    ,
    loadComponent: () => import('../features/purchase-orders/purchase-orders.page').then(m => m.PurchaseOrdersPage)
  },
  {
    path: 'ordens-compra-cadastro',
    canActivate: [hubPermissionGuard],
    data: { permission: 'opened_order.view' },
    providers: [
      provideHttpClient(withRequestsMadeViaParent()),
      OpenedBuyOrderService
    ],
    loadComponent: () => import('../features/ordens-compra/ordens-compra.page').then((m) => m.OrdensCompraPage),
  },
];
