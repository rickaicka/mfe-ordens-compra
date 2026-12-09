import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PurchaseOrdersService } from './purchase-orders.service';

describe('PurchaseOrdersService: catálogo unificado ordenado no servidor', () => {
  let service: PurchaseOrdersService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(PurchaseOrdersService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  const request = (page: number) => http.expectOne(r =>
    r.url.endsWith('/quotation-maps/purchase-orders/options/') &&
    r.params.get('kind') === 'catalog' && r.params.get('search') === 'cimento' &&
    r.params.get('page') === String(page) && r.params.get('page_size') === '20');
  it('preserva a ordem do servidor e IDs iguais de tipos diferentes', () => {
    let result: unknown;
    service.searchCatalog('cimento', 1, 20).subscribe(value => result = value);
    const items = [{id: 7, name: 'Cimento A', kind: 'supply'}, {id: 7, name: 'Cimento B', kind: 'composition'}];
    request(1).flush({results: items, count: 21, next: 'next', previous: null});
    expect(result).toEqual({items, total: 21, hasMore: true});
  });
  it('usa a paginação única, sem dividir o tamanho da página', () => {
    let result: unknown;
    service.searchCatalog('cimento', 2, 20).subscribe(value => result = value);
    const items = [{id: 8, name: 'Cimento Z', kind: 'composition'}];
    request(2).flush({results: items, count: 21, next: null, previous: 'prev'});
    expect(result).toEqual({items, total: 21, hasMore: false});
  });
  it('propaga falhas do BFF', () => {
    let error: unknown;
    service.searchCatalog('cimento', 1, 20).subscribe({error: value => error = value});
    request(1).flush({detail: 'Forbidden'}, {status: 403, statusText: 'Forbidden'});
    expect(error).toMatchObject({status: 403});
  });
});
