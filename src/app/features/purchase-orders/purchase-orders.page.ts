import { Component, ChangeDetectorRef, DestroyRef, inject, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { ButtonComponent, CardSquareComponent, DrxAutocompleteComponent, DrxCalendarComponent, DrxDataTableComponent,
  DrxEditableTableComponent, DrxEditableCellDefDirective, DrxEditableEditorDefDirective, DrxEditableAutofocusDirective, DrxEditableNextOnEnterDirective,
  DrxEditableCommitOnEnterDirective, InputComponent, SaveFooterComponent, TextareaComponent, TabsComponent, DrxSelectComponent, HubIconComponent,
  type DrxEditableTableColumn, type DrxTableColumn, type DrxTableAction, type DrxTableQuery, type DrxTableRowAction, type DrxTabItem, type DrxEditableValidationErrors } from '@daruix/hub-ui';
import { Option, Order, OrderLine, PurchaseOrdersService, type CatalogOption, type OrderChange } from './purchase-orders.service';
import { moneyMask, decimalPt, canonical, scaled, lineCents, taxCents, validRate, brlCents, brl, toPt } from './oc-money';
import { OcPdfViewer, ocPdfName } from '../ordens-compra/oc-pdf-viewer';

interface Draft { id?:number; source_index?:number|null; description:string; unit:string; quantity:string; price:string; icms_rate:string; ipi_rate:string; period:string; period_unit:string; brand:string; notes:string; catalog_id:number|null; catalog_kind:'supply'|'composition'|null; }
interface Row extends Draft { id:number; }
const initialQuery:DrxTableQuery={search:'',page:1,pageSize:20,filters:{},sort:null};
const statusLabel=(s:string)=>s==='DELIVERED'?'Entregue':'Gerada';
const originLabel=(s:string)=>s==='MANUAL'?'Avulsa':'Mapa de Cotação';
const dateLabel=(s:string|null)=>s?s.slice(0,10).split('-').reverse().join('/'):'—';
@Component({selector:'app-purchase-orders',standalone:true,
  imports:[ButtonComponent,CardSquareComponent,DrxAutocompleteComponent,DrxCalendarComponent,DrxDataTableComponent,
    DrxEditableTableComponent,DrxEditableCellDefDirective,DrxEditableEditorDefDirective,DrxEditableAutofocusDirective,DrxEditableNextOnEnterDirective,
    DrxEditableCommitOnEnterDirective,InputComponent,SaveFooterComponent,TextareaComponent,TabsComponent,DrxSelectComponent,HubIconComponent,OcPdfViewer],
  templateUrl:'./purchase-orders.page.html',styleUrl:'./purchase-orders.page.scss'})
export class PurchaseOrdersPage {
  private api=inject(PurchaseOrdersService); private route=inject(ActivatedRoute); private router=inject(Router);
  private cdr=inject(ChangeDetectorRef); private destroy=inject(DestroyRef);
  private viewer=viewChild(OcPdfViewer);
  readonly routeMode=this.route.snapshot.data['mode'] as 'list'|'new'|'detail';
  editing=false; changeReason=''; decisionNote=''; notice=''; canApproveChanges=false;
  get mode(){return this.editing?'new':this.routeMode;}
  readonly changeLabel=(s?:string|null)=>({PENDING:'Aguardando autorização',REVIEW:'Aguardando aprovação da revisão',APPROVED:'Autorizada',REJECTED:'Reprovada',CANCELLED:'Cancelada',APPLIED:'Concluída'} as Record<string,string>)[s??'']??'—';
  busy=false; error=''; canCreate=false; count=0; query=initialQuery; orders:Order[]=[]; order:Order|null=null;
  private request=0; private rowId=0;
  readonly moneyMask=moneyMask; readonly decimalPt=decimalPt; readonly brl=brl; readonly dateLabel=dateLabel; readonly originLabel=originLabel; readonly statusLabel=statusLabel;
  readonly cols:DrxTableColumn<Order>[]=[
    {key:'code',label:'OC',value:r=>r.code,filterable:true,sortable:true},
    {key:'pc',label:'PC',value:r=>r.pc,filterable:true,sortable:true},
    {key:'work',label:'Obra',value:r=>r.work,filterable:true,sortable:true},
    {key:'supplier_name',label:'Fornecedor',value:r=>r.supplier_name,filterable:true,sortable:true},
    {key:'created_at',label:'Emissão',value:r=>r.created_at,display:r=>dateLabel(r.created_at),filterable:true,filter:{type:'date'},sortable:true},
    {key:'promised_delivery_at',label:'Entrega prevista',value:r=>r.promised_delivery_at,display:r=>dateLabel(r.promised_delivery_at),filterable:true,filter:{type:'date'},sortable:true},
    {key:'origin',label:'Origem',value:r=>r.origin,display:r=>originLabel(r.origin),filterable:true,filter:{type:'select',options:[{value:'MANUAL',label:'Avulsa'},{value:'QUOTATION_MAP',label:'Mapa de Cotação'}]}},
    {key:'labor_contract_number',label:'Contrato',value:r=>r.labor_contract_number??'—',filterable:true},
    {key:'status',label:'Status',value:r=>r.status,display:r=>statusLabel(r.status),filterable:true,filter:{type:'select',options:[{value:'GENERATED',label:'Gerada'},{value:'DELIVERED',label:'Entregue'}]}},
    {key:'total',label:'Valor total',value:r=>r.total,display:r=>brl(r.total),align:'right',sortable:true},
  ];
  readonly detailCols:DrxTableColumn<OrderLine>[]=[
    {key:'description',label:'Descrição',value:r=>r.description}, {key:'unit',label:'Un.',value:r=>r.unit},
    {key:'quantity',label:'Qtd.',value:r=>r.quantity,display:r=>this.decimalLabel(r.quantity)}, {key:'unit_price',label:'Unitário',value:r=>r.unit_price,align:'right',display:r=>this.unitPriceLabel(toPt(r.unit_price))},
    {key:'period',label:'Período',value:r=>r.period?`${r.period} ${r.period_unit}`:'—'},
    {key:'icms_rate',label:'ICMS (%)',value:r=>this.rateLabel(r.icms_rate),align:'right'},
    {key:'ipi_rate',label:'IPI (%)',value:r=>this.rateLabel(r.ipi_rate),align:'right'},
    {key:'ipi_value',label:'IPI (R$)',value:r=>r.ipi_value==null?'—':brl(r.ipi_value),align:'right'},
    {key:'total',label:'Subtotal sem IPI',value:r=>r.total,display:r=>brl(r.total),align:'right'},
  ];
  term(o:Order,key:string){return String(o.terms?.[key]??'');}
  readonly actions:DrxTableAction<Order>[]=[{id:'view',label:'Visualizar OC',icon:'eye'},{id:'pdf',label:'Abrir PDF',icon:'file-text'},{id:'download',label:'Baixar PDF',icon:'download'}];
  readonly key=(r:Order)=>r.id;
  readonly tabs:DrxTabItem[]=[{id:'dados',label:'Dados da OC',icon:'clipboard'},{id:'itens',label:'Itens',icon:'list'},{id:'valores',label:'Valores e condições',icon:'calculator'}];
  tab='dados'; pc:Option|null=null; supplier:Option|null=null; contract:Option|null=null;
  contact='';phone='';payment='';deliveryTime='';promised='';due='';notes='';cno='';warranty='';measurement='';
  deliveryDays=''; deliveryDayType='CALENDAR'; private previousDelivery='';
  private readonly standardPayments=['À vista','Antecipado','7 DDL','14 DDL','21 DDL','28 DDL','30 DDL','35 DDL','42 DDL','45 DDL','60 DDL','90 DDL','28/35 DDL','30/60 DDL','30/60/90 DDL','28 DFM'];
  readonly dayTypeOptions=[{value:'CALENDAR',label:'Dias corridos'},{value:'BUSINESS',label:'Dias úteis'}];
  get paymentOptions(){
    const values=this.standardPayments.includes(this.payment)||!this.payment?this.standardPayments:[...this.standardPayments,this.payment];
    return values.map(value=>({value,label:value}));
  }
  get validDeliveryDays(){return !this.deliveryDays||(/^[1-9]\d{0,3}$/.test(this.deliveryDays)&&this.dayTypeOptions.some(o=>o.value===this.deliveryDayType));}
  get deliveryTerm(){return this.deliveryDays?`${Number(this.deliveryDays)} dias ${this.deliveryDayType==='BUSINESS'?'úteis':'corridos'}`:this.previousDelivery;}
  get legacyDelivery(){return this.deliveryDays?'':this.previousDelivery;}
  setDeliveryDays(value:string){this.deliveryDays=value.replace(/\D/g,'').slice(0,4);this.previousDelivery='';if(this.deliveryDays)this.promised='';}
  setDeliveryDayType(value:string){this.deliveryDayType=value; if(this.deliveryDays)this.promised='';}
  private restoreDelivery(value:string){
    const match=/^([1-9]\d{0,3})\s+dias?\s+(úteis|uteis|corridos)$/i.exec(value.trim());
    this.deliveryDays=match?.[1]??'';
    this.deliveryDayType=match&&/^(ú|u)/i.test(match[2])?'BUSINESS':'CALENDAR';
    this.previousDelivery=match?'':value;
    if(match)this.promised='';
  }
  invoiceAddress='';billingAddress='';deliveryAddress='';
  freight='';discount='';other='';
  readonly identify=(o:Option)=>o.id; readonly display=(o:Option)=>o.code||o.name; readonly secondary=(o:Option)=>[o.code?o.name:'',o.description].filter(Boolean).join(' · ');
  readonly pcSearch=this.api.search(()=> 'pc'); readonly supplierSearch=this.api.search(()=> 'supplier');
  readonly contractSearch=this.api.search(()=> 'contract',()=>this.pc?.id??null);
  readonly catalogSearch=this.api.searchCatalog;
  rows:readonly Row[]=[];
  readonly createDraft=():Draft=>({description:'',unit:'',quantity:'1',price:'',icms_rate:'',ipi_rate:'',period:'',period_unit:'',brand:'',notes:'',catalog_id:null,catalog_kind:null});
  draft=this.createDraft();
  readonly rowKey=(r:Row)=>r.id;
  readonly toDraft=(r:Row):Draft=>this.normalizeDraft({...r});
  readonly createRow=(d:Draft):Row=>({...this.normalizeDraft(d),id:++this.rowId});
  readonly updateRow=(r:Row,d:Draft):Row=>({...this.normalizeDraft(d),id:r.id});
  readonly validate=(d:Draft):DrxEditableValidationErrors=>{
    const errors:Record<string,string>={};
    if(((!d.catalog_id||!d.catalog_kind)&&!(this.editing&&d.source_index!=null&&this.order?.lines?.[d.source_index]?.description===d.description))||!d.description.trim()||d.description.length>500)errors['description']='Selecione um insumo ou uma composição do catálogo.';
    if(!d.unit.trim()||d.unit.length>30)errors['unit']='Informe a unidade.';
    if(scaled(d.quantity,6)<=0n||canonical(d.quantity).split('.')[0].length>10)errors['quantity']='Quantidade inválida.';
    if(!d.price||!/^\d+(\.\d{0,6})?$/.test(canonical(d.price)))errors['price']='Informe o valor unitário.';
    for(const key of ['icms_rate','ipi_rate'] as const) if(!validRate(d[key])||(this.headerTaxes&&!!d[key])) errors[key]='Informe uma alíquota de 0 a 100%.';
    if(d.period&&(!/^\d{1,6}$/.test(d.period)||Number(d.period)<1||!d.period_unit.trim()))errors['period']='Informe período e unidade válidos.';
    if(!d.period&&d.period_unit.trim())errors['period_unit']='Informe o período.';
    return errors;
  };
  readonly columns:DrxEditableTableColumn<Row,Draft>[]=[
    {key:'order',label:'Ordem',value:r=>this.rows.findIndex(x=>x.id===r.id)+1,editor:'readonly',draftValue:d=>d.id==null?this.rows.length+1:this.rows.findIndex(x=>x.id===d.id)+1,width:'82px',align:'center'},
    {key:'description',label:'Composição / Serviço / Insumo',value:r=>r.description,editor:'text',width:'360px'},
    {key:'unit',label:'Unidade',value:r=>r.unit,editor:'text',width:'92px',align:'center'},
    {key:'quantity',label:'Quantidade',value:r=>r.quantity,display:r=>this.editDecimal(r.quantity),editor:'text',width:'118px',align:'right'},
    {key:'price',label:'Unitário (R$)',value:r=>r.price,display:r=>this.unitPriceLabel(r.price),editor:'text',width:'145px',align:'right'},
    {key:'icms_rate',label:'ICMS (%)',value:r=>r.icms_rate,display:r=>this.editDecimal(r.icms_rate)||'—',editor:'text',width:'100px',align:'right'},
    {key:'ipi_rate',label:'IPI (%)',value:r=>r.ipi_rate,display:r=>this.editDecimal(r.ipi_rate)||'—',editor:'text',width:'100px',align:'right'},
    {key:'period',label:'Período',value:r=>r.period,editor:'text',width:'90px',align:'center'},
    {key:'period_unit',label:'Un. período',value:r=>r.period_unit,editor:'text',width:'110px',align:'center'},
    {key:'brand',label:'Marca',value:r=>r.brand,editor:'text',width:'140px'},
    {key:'notes',label:'Especificação',value:r=>r.notes,editor:'text',width:'200px'},
    {key:'ipi_value',label:'IPI (R$)',value:r=>brlCents(taxCents(lineCents(r.quantity,r.price,r.period),r.ipi_rate)),editor:'readonly',draftValue:d=>brlCents(taxCents(lineCents(d.quantity,d.price,d.period),d.ipi_rate)),width:'120px',align:'right'},
    {key:'subtotal',label:'Subtotal sem IPI',value:r=>brlCents(lineCents(r.quantity,r.price,r.period)),editor:'readonly',draftValue:d=>brlCents(lineCents(d.quantity,d.price,d.period)),width:'130px',align:'right'},
  ];
  get subtotal(){return this.rows.reduce((sum,r)=>sum+lineCents(r.quantity,r.price,r.period),0n);}
  get headerTaxes(){return this.editing&&this.order?.terms?.['calculation_version']!=='ITEM_TAX_V1'&&!(this.order?.lines??[]).some(r=>r.icms_rate!==undefined||r.ipi_rate!==undefined)&&!!(this.legacyTax('ipi')||this.legacyTax('icms'));}
  legacyTax(k:string){return scaled(toPt(String(this.order?.terms?.[k]??'0')),2);}
  get ipi(){if(this.headerTaxes)return this.legacyTax('ipi');return this.rows.reduce((sum,r)=>sum+taxCents(lineCents(r.quantity,r.price,r.period),r.ipi_rate),0n);}
  get icms(){if(this.headerTaxes)return this.legacyTax('icms');return this.rows.reduce((sum,r)=>sum+taxCents(lineCents(r.quantity,r.price,r.period),r.icms_rate),0n);}
  get total(){return this.subtotal+scaled(this.freight,2)+scaled(this.other,2)+this.ipi-scaled(this.discount,2);}
  get originalTotal(){return scaled(toPt(this.order?.total??'0'),2);}
  get approvalLimit(){return scaled(toPt(this.order?.approval_limit??'0'),2);}
  get revisionDelta(){const diff=this.total-this.originalTotal;return diff<0n?-diff:diff;}
  get exceedsLimit(){return this.revisionDelta>this.approvalLimit;}
  changeLimit(c:OrderChange):string {
    if(c.approval_limit_used!=null)return brl(c.approval_limit_used);
    if(c.requester_approval_limit!=null)return brl(c.requester_approval_limit)+' (atual)';
    return 'Não registrada';
  }
  changeProposedTotal(c:OrderChange):string|null{return c.proposed_total??c.after_total??null;}
  impactLabel(before:bigint,after:bigint):string {
    const delta=after-before;
    return delta===0n?brlCents(0n)+' (sem impacto financeiro)':(delta>0n?'+':'−')+brlCents(delta>0n?delta:-delta)+(delta>0n?' (aumento)':' (redução)');
  }
  changeImpact(c:OrderChange):string {
    const proposed=this.changeProposedTotal(c);
    if(c.before_total==null||proposed==null)return 'Aguardando envio da revisão';
    return this.impactLabel(scaled(toPt(c.before_total),2),scaled(toPt(proposed),2));
  }
  optionalMoney(value:string|null|undefined):string{return value==null?'—':brl(value);}

  get showingPendingApprovals(){return this.query.filters['change_status']==='PENDING';}
  pendingApprovals(){
    const filters={...this.query.filters};
    if(this.showingPendingApprovals)delete filters['change_status'];
    else filters['change_status']='PENDING';
    return this.load({...this.query,page:1,filters});
  }
  proposedText(value:unknown):string{return value==null||value===''?'—':typeof value==='object'?JSON.stringify(value):String(value);}
  readonly proposedTermLabels:Record<string,string>={payment:'Pagamento',delivery:'Prazo de entrega',delivery_time:'Horário de entrega',due_date:'Vencimento',notes:'Observações',cno:'CNO',warranty:'Garantia',measurement:'Medição',freight:'Frete (R$)',discount:'Desconto (R$)',other:'Outros impostos / despesas (R$)',ipi:'IPI (R$)',icms:'ICMS (R$)'};
  get proposedTermChanges(){const o=this.order,p=o?.proposed_revision;if(!o||!p)return [];
    const changes=Object.entries(this.proposedTermLabels).map(([k,label])=>({label,before:this.proposedText(o.terms?.[k]),after:this.proposedText(p.terms[k])}));
    const a=(o.terms?.['addresses']??{}) as Record<string,unknown>,b=(p.terms['addresses']??{}) as Record<string,unknown>;
    for(const [k,label] of Object.entries({invoice:'Faturamento',billing:'Cobrança',delivery:'Local de entrega'})){changes.push({label,before:this.proposedText(a[k]),after:this.proposedText(b[k])});}
    for(const [k,label] of Object.entries({contact:'Contato',phone:'Telefone'})){changes.push({label,before:this.proposedText(o.supplier_snapshot?.[k]),after:this.proposedText(p.supplier_snapshot[k])});}
    changes.push({label:'Contrato (ID)',before:this.proposedText(o.labor_contract),after:this.proposedText(p.labor_contract)},{label:'Previsão de entrega',before:dateLabel(o.promised_delivery_at),after:dateLabel(p.promised_delivery_at)});
    return changes.filter(c=>c.before!==c.after);
  }
  rateInput(value:string){return value.trim().replace('.',',');}
  private decimalLabel(value:string,minDecimals=0):string{
    const [whole,fraction='']=toPt(value).split(',');
    const decimals=fraction.replace(/0+$/,'').padEnd(minDecimals,'0');
    return whole+(decimals?','+decimals:'');
  }
  // Valores de edição usam pt-BR; os da API usam ponto decimal.
  // Remove apenas zeros finais, sem arredondar nem converter para Number.
  private editDecimal(value:string,minDecimals=0):string {
    return value.trim() ? this.decimalLabel(canonical(value),minDecimals) : '';
  }
  private normalizeDraft(d:Draft):Draft {
    return {...d,quantity:this.editDecimal(d.quantity),price:this.editDecimal(d.price,2),
      icms_rate:this.editDecimal(d.icms_rate),ipi_rate:this.editDecimal(d.ipi_rate)};
  }
  rateLabel(value?:string|null){return value==null?'—':this.decimalLabel(value)+'%';}
  fmt=brlCents;
  get valid(){return !!this.pc&&!!this.supplier&&this.rows.length>0&&this.total>=0n&&this.rows.every(r=>!Object.keys(this.validate(r)).length)&&this.isDraftEmpty(this.draft)&&this.validDeliveryDays;}
  setPc(o:Option|null){this.pc=o;this.contract=null;this.invoiceAddress=o?.addresses?.invoice??'';this.billingAddress=o?.addresses?.billing??'';this.deliveryAddress=o?.addresses?.delivery??'';}
  setSupplier(o:Option|null){this.supplier=o;this.contact=o?.contact??'';this.phone=o?.phone??'';this.payment=o?.payment??'';this.restoreDelivery(o?.delivery??'');}
  // A linha inicial (quantidade 1) não é um item pendente.
  readonly isDraftEmpty=(d:Draft):boolean=>d.id==null&&!d.catalog_id&&!d.catalog_kind&&
    !d.description.trim()&&!d.unit.trim()&&d.quantity==='1'&&!d.price.trim()&&
    validRate(d.icms_rate)&&validRate(d.ipi_rate)&&!scaled(d.icms_rate,4)&&!scaled(d.ipi_rate,4)&&!d.period.trim()&&!d.period_unit.trim()&&!d.brand.trim()&&!d.notes.trim();
  readonly itemDisplay=(o:CatalogOption)=>o.name;
  readonly itemIdentify=(o:CatalogOption)=>`${o.kind}:${o.id}`;
  readonly itemSecondary=(o:CatalogOption)=>[
    o.kind==='composition'?'Composição / Serviço':'Insumo / Serviço direto',
    o.unit?`Un.: ${o.unit}`:'',
  ].filter(Boolean).join(' • ');
  catalogOption(d:Draft):CatalogOption|null{
    return d.catalog_id && d.catalog_kind
      ? {id:d.catalog_id,name:d.description,unit:d.unit,kind:d.catalog_kind}
      : null;
  }
  pickItem(o:CatalogOption,patch:(d:Partial<Draft>)=>void){
    patch({description:o.name,unit:o.unit??'',catalog_id:o.id,catalog_kind:o.kind});
  }
  clearItem(patch:(d:Partial<Draft>)=>void){patch({description:'',unit:'',catalog_id:null,catalog_kind:null});}
  unitPriceLabel(value:string):string{
    return 'R$\u00a0'+this.decimalLabel(canonical(value),2);
  }
  refresh(){if(!this.destroy.destroyed)this.cdr.markForCheck();}
  fail(e:unknown){this.error=e instanceof HttpErrorResponse&&e.error? (typeof e.error==='object'?JSON.stringify(e.error):e.message):'Não foi possível concluir a operação.';}
  async ngOnInit(){if(this.routeMode==='list')await this.load(initialQuery);else if(this.routeMode==='detail')await this.reloadDetail();}
  async reloadDetail(){this.busy=true;this.error='';try{this.order=await firstValueFrom(this.api.detail(Number(this.route.snapshot.paramMap.get('id'))));}catch(e){this.fail(e);}finally{this.busy=false;this.refresh();}}
  private async changeAction(action:()=>Promise<Order>){if(this.busy)return;this.busy=true;this.error='';this.notice='';try{this.order=await action();this.changeReason='';this.decisionNote='';}catch(e){this.fail(e);}finally{this.busy=false;this.refresh();}}
  requestChange(){const o=this.order;if(o?.can_request_change&&this.changeReason.trim())return this.changeAction(()=>firstValueFrom(this.api.requestChange(o.id,this.changeReason)));return;}
  decideChange(decision:'APPROVE'|'REJECT'){const o=this.order;if(o?.can_decide_change&&o.change&&(decision==='APPROVE'||this.decisionNote.trim())){const id=o.change.id;return this.changeAction(()=>firstValueFrom(this.api.decideChange(o.id,id,decision,this.decisionNote,o.change!.status)));}return;}
  cancelChange(){const o=this.order;if(o?.can_cancel_change&&o.change){const id=o.change.id;return this.changeAction(()=>firstValueFrom(this.api.cancelChange(o.id,id)));}return;}
  startEdit(){const o=this.order;if(!o?.can_edit_change||!o.change)return;
    this.pc={id:o.proposal,code:o.pc,name:o.work};this.supplier={id:o.supplier,name:o.supplier_name};this.contract=o.labor_contract?{id:o.labor_contract,name:o.labor_contract_number??'',code:o.labor_contract_number??''}:null;
    this.contact=o.supplier_snapshot?.['contact']??'';this.phone=o.supplier_snapshot?.['phone']??'';
    this.payment=this.term(o,'payment');this.deliveryTime=this.term(o,'delivery_time');this.promised=o.promised_delivery_at??'';this.due=this.term(o,'due_date');this.notes=this.term(o,'notes');this.cno=this.term(o,'cno');this.warranty=this.term(o,'warranty');this.measurement=this.term(o,'measurement');
    this.restoreDelivery(this.term(o,'delivery'));if(!this.deliveryDays)this.promised=o.promised_delivery_at??'';
    const a=(o.terms?.['addresses']??{}) as Record<string,string>;this.invoiceAddress=a['invoice']??'';this.billingAddress=a['billing']??'';this.deliveryAddress=a['delivery']??'';
    const money=(k:string)=>brlCents(scaled(toPt(this.term(o,k)||'0'),2)).replace(/^R\$ /,'');
    this.freight=money('freight');this.discount=money('discount');this.other=money('other');
    this.rowId=0;this.rows=(o.lines??[]).map((r,index)=>({id:++this.rowId,source_index:index,description:r.description,unit:r.unit,quantity:this.decimalLabel(r.quantity),price:this.decimalLabel(r.unit_price,2),icms_rate:r.icms_rate==null?'':this.decimalLabel(r.icms_rate),ipi_rate:r.ipi_rate==null?'':this.decimalLabel(r.ipi_rate),period:r.period==null?'':String(r.period),period_unit:r.period_unit??'',brand:r.brand??'',notes:r.notes??'',catalog_id:r.catalog_id??null,catalog_kind:r.catalog_kind??null}));
    this.draft=this.createDraft();this.tab='dados';this.editing=true;this.error='';this.notice='';this.refresh();
  }
  async exitEdit(){this.editing=false;this.rows=[];this.draft=this.createDraft();await this.reloadDetail();}
  async historicalPdf(o:Order,c:OrderChange,version:'before'|'after'){try{const blob=await firstValueFrom(this.api.changePdf(o.id,c.id,version));await this.viewer()?.open(blob,o.code+'-R'+String(version==='before'?c.base_revision:c.base_revision+1).padStart(2,'0'));}catch(e){this.fail(e);this.refresh();}}

  async load(q:DrxTableQuery){const token=++this.request;this.query=q;this.busy=true;this.error='';try{const p=await firstValueFrom(this.api.list(q));if(token===this.request){this.orders=p.results;this.count=p.count;this.canCreate=!!p.can_create;this.canApproveChanges=!!p.can_approve_changes;}}catch(e){if(token===this.request)this.fail(e);}finally{if(token===this.request)this.busy=false;this.refresh();}}
  newOrder(){return this.router.navigate(['todas','novo'],{relativeTo:this.route.parent});}
  back(){return this.editing?this.exitEdit():this.router.navigate(['todas'],{relativeTo:this.route.parent});}
  rowAction(e:DrxTableRowAction<Order>){if(e.action.id==='pdf')void this.pdf(e.row);else if(e.action.id==='download')void this.downloadPdf(e.row);else void this.router.navigate(['todas',e.row.id],{relativeTo:this.route.parent});}
  async downloadPdf(o:Order){try{const blob=await firstValueFrom(this.api.pdf(o.id));const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=ocPdfName(o.code)+'.pdf';document.body.appendChild(link);try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}}catch(e){this.fail(e);this.refresh();}}
  async pdf(o:Order){try{const blob=await firstValueFrom(this.api.pdf(o.id));await this.viewer()?.open(blob,o.code);}catch(e){this.fail(e);this.refresh();}}
  async save(keep:boolean){if(!this.valid||this.busy)return;this.busy=true;this.error='';try{
    const body={proposal:this.pc!.id,supplier:this.supplier!.id,labor_contract:this.contract?.id??null,contact:this.contact,phone:this.phone,
      promised_delivery_at:this.deliveryDays?null:(this.promised||null),due_date:this.due||null,payment:this.payment,delivery:this.deliveryTerm,delivery_time:this.deliveryTime,
      notes:this.notes,cno:this.cno,warranty:this.warranty,measurement:this.measurement,addresses:{invoice:this.invoiceAddress,billing:this.billingAddress,delivery:this.deliveryAddress},
      freight:canonical(this.freight),discount:canonical(this.discount),other:canonical(this.other),
      lines:this.rows.map(r=>({...(this.editing?{source_index:r.source_index??null}:{}),description:r.description,unit:r.unit,quantity:canonical(r.quantity),unit_price:canonical(r.price),icms_rate:r.icms_rate.trim()?canonical(r.icms_rate):null,ipi_rate:r.ipi_rate.trim()?canonical(r.ipi_rate):null,period:r.period?Number(r.period):null,period_unit:r.period_unit,brand:r.brand,notes:r.notes,catalog_kind:r.catalog_kind,catalog_id:r.catalog_id}))};
    if(this.editing){
      const o=this.order;if(!o?.can_edit_change||!o.change)throw new Error('Autorização indisponível');
      this.order=await firstValueFrom(this.api.applyChange(o.id,{...body,change_id:o.change.id}));
      this.notice=this.order.change_status==='REVIEW'?'Revisão enviada para aprovação. O valor e o PDF vigentes permanecem inalterados.':'Revisão salva com sucesso dentro da alçada.';
      this.editing=false;this.rows=[];this.draft=this.createDraft();return;
    }
    const saved=await firstValueFrom(this.api.create(body));
    // Nunca emitir outra OC ao clicar novamente após resposta de sucesso.
    this.order=saved; this.rows=[]; this.draft=this.createDraft();
    await this.router.navigate(keep?['todas',saved.id]:['todas'],{relativeTo:this.route.parent});
  }catch(e){this.fail(e);}finally{this.busy=false;this.refresh();}}
}
