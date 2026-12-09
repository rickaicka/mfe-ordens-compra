import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs';
import type { DrxAutocompleteSearch, DrxTableQuery } from '@daruix/hub-ui';
import { environment } from '../../../environments/environment';

export interface Option { id: number; code?: string; name: string; description?: string; unit?: string; contact?: string; phone?: string; payment?: string; delivery?: string; addresses?: {invoice:string; billing:string; delivery:string}; }
export type CatalogKind = 'supply' | 'composition';
export interface CatalogOption extends Option { kind: CatalogKind; }
export interface OrderChange { id:number; status:string; reason:string; decision_note:string; requester:string; decided_by:string; base_revision:number; requested_at:string; decided_at:string|null; applied_at:string|null; cancelled_at:string|null; cancelled_by:string; before_total:string; after_total:string|null; proposed_total?:string|null; revision_delta?:string|null; approval_limit_used?:string|null; requester_approval_limit?:string|null; final_decided_by?:string; final_decided_at?:string|null; final_decision_note?:string; }
export interface OrderLine { catalog_id?:number|null; catalog_kind?:CatalogKind|null; id: number; description: string; unit: string; quantity: string; unit_price: string; period: number|null; period_unit: string; notes: string; brand: string; total: string; icms_rate?: string | null; ipi_rate?: string | null; icms_value?: string; ipi_value?: string; }
export interface ProposedRevision { revision:number; total:string; labor_contract:number|null; lines:OrderLine[]; terms:Record<string,unknown>; supplier_snapshot:Record<string,string>; promised_delivery_at:string|null; }
export interface Order {
  approval_limit?:string; proposed_revision?:ProposedRevision|null;
  id: number; proposal:number; supplier:number; labor_contract:number|null; revision:number; change_status?:string|null; change?:OrderChange|null; changes?:OrderChange[]; can_request_change?:boolean; can_decide_change?:boolean; can_edit_change?:boolean; can_cancel_change?:boolean; code: string; pc: string; work: string; supplier_name: string; origin: 'MANUAL'|'QUOTATION_MAP';
  quotation_map: string|null; labor_contract_number: string|null; total: string; created_at: string;
  promised_delivery_at: string|null; delivered_at: string|null; status: 'GENERATED'|'DELIVERED';
  lines?: OrderLine[]; terms?: Record<string,unknown>; issuer?: string;
  supplier_snapshot?: Record<string,string>;
}
interface Page<T> { count: number; next: string|null; previous: string|null; results: T[]; can_create?: boolean; can_approve_changes?:boolean; }
@Injectable({providedIn:'root'})
export class PurchaseOrdersService {
  private http = inject(HttpClient);
  private api = environment.apiUrl.replace(/\/+$/, '') + '/quotation-maps/purchase-orders/';
  list(q: DrxTableQuery) {
    const params: Record<string,string|number> = {page:q.page,page_size:q.pageSize,search:q.search,...q.filters};
    if(q.sort){params['sort']=q.sort.key;params['direction']=q.sort.direction;}
    return this.http.get<Page<Order>>(this.api,{params});
  }
  detail(id: number){return this.http.get<Order>(this.api+id+'/');}
  requestChange(id:number,reason:string){return this.http.post<Order>(this.api+id+'/request-change/',{reason});}
  decideChange(id:number,change_id:number,decision:'APPROVE'|'REJECT',note:string,expected_status:string){return this.http.post<Order>(this.api+id+'/decide-change/',{change_id,decision,note,expected_status});}
  cancelChange(id:number,change_id:number){return this.http.post<Order>(this.api+id+'/cancel-change/',{change_id});}
  applyChange(id:number,body:object){return this.http.post<Order>(this.api+id+'/apply-change/',body);}
  changePdf(id:number,changeId:number,version:'before'|'after'){return this.http.get(this.api+id+'/change-pdf/'+changeId+'/',{params:{version},responseType:'blob'});}
  create(body: object){return this.http.post<Order>(this.api,body);}
  pdf(id: number){return this.http.get(this.api+id+'/pdf/',{responseType:'blob'});}
  search(kind:()=>string, proposal:()=>number|null=()=>null): DrxAutocompleteSearch<Option> {
    return (search,page,pageSize)=>this.http.get<Page<Option>>(this.api+'options/',{params:{kind:kind(),proposal:proposal()??'',search,page,page_size:pageSize}})
      .pipe(map(r=>({items:r.results,total:r.count,hasMore:!!r.next})));
  }

  /** O BFF combina e ordena o catálogo inteiro antes da paginação. */
  readonly searchCatalog: DrxAutocompleteSearch<CatalogOption> = (search, page, pageSize) =>
    this.http.get<Page<CatalogOption>>(this.api+'options/', {
      params: {kind: 'catalog', search, page, page_size: pageSize},
    }).pipe(map(r => ({items: r.results, total: r.count, hasMore: !!r.next})));
}
