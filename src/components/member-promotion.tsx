import { useEffect, useState } from 'react'
import { api, errorMessage, RequestError } from '@/lib/api'
import { Button } from './ui/button'
import { Input } from './ui/input'
import type { ServerOrder } from '@/lib/use-store'
import type { MemberStoreId, PromotionQuote, PromotionSelection } from '../../shared/member-promotions'
import { readInvitation } from '@/lib/member-invitation'
import './member-center.css'

export type PromotionState = { key: string; quote: PromotionQuote | null; fallback?: PromotionSelection | null }
type QuoteCheck = { key: string; requestKey: string; quote: PromotionQuote | null; error: string }

export function PromotionChooser({ store, email, plan, price, couponCode, quoteKey: key, onChange }: { store: MemberStoreId; email: string; plan: string; price: number; couponCode: string; quoteKey: string; onChange: (value: PromotionState) => void }) {
  const [inviteCode] = useState(() => readInvitation(store))
  const [newcomer, setNewcomer] = useState(false)
  const [spend, setSpend] = useState('0')
  const [checked, setChecked] = useState<QuoteCheck | null>(null)
  const [revision, setRevision] = useState(0)
  const quoteEmail = email.trim().toLowerCase()
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(quoteEmail)
  const rewardCents = couponCode ? 0 : Math.round(Number(spend) * 100)
  const useNewcomer = !couponCode && newcomer
  const hasActivityDiscount = useNewcomer || rewardCents !== 0
  const requestKey = JSON.stringify([key, useNewcomer, rewardCents, revision])
  const currentCheck = checked?.requestKey === requestKey ? checked : null
  const eligibility = checked?.key === key ? checked.quote : null
  const error = currentCheck?.error ?? ''
  const loading = validEmail && !currentCheck
  const quote = currentCheck && !error ? currentCheck.quote : null
  let invitationNotice = ''
  if (inviteCode && !validEmail) {
    invitationNotice = '请先填写下单邮箱，系统会自动核对好友邀请和首单优惠。'
  } else if (inviteCode && eligibility && !error) {
    if (!eligibility.inviteValid) invitationNotice = '未找到有效的好友邀请，你仍可继续下单。'
    else if (!eligibility.newcomerEligible) invitationNotice = '已识别好友邀请，此邮箱暂不符合首单优惠条件。'
    else invitationNotice = '已识别邀请来源。好友的首笔真实付费订单完成充值后，可为邀请者带来奖励。'
  }

  useEffect(() => {
    onChange({ key, quote: null })
    if (!validEmail) return
    const controller = new AbortController()
    const selection = { inviteCode, newcomer: useNewcomer, rewardCents }
    const timer = setTimeout(() => {
      void api<PromotionQuote>('/api/orders/promotion-quote', { plan, email: quoteEmail, couponCode: couponCode || undefined, promotion: selection }, controller.signal)
        .then(value => {
          if (controller.signal.aborted) return
          if (value.originalCents !== Math.round(price * 100)) throw new RequestError('商品价格已变化，请关闭窗口后重新选择。', 409)
          setChecked({ key, requestKey, quote: value, error: '' })
          onChange({ key, quote: value })
        })
        .catch(cause => {
          if (controller.signal.aborted) return
          const temporarilyUnavailable = !(cause instanceof RequestError) || cause.status === 429 || cause.status >= 500
          const fallback = temporarilyUnavailable && !couponCode && !hasActivityDiscount ? (inviteCode ? selection : null) : undefined
          setChecked(previous => ({ key, requestKey, quote: previous?.key === key ? previous.quote : null, error: errorMessage(cause) }))
          onChange({ key, quote: null, fallback })
        })
    }, 350)
    return () => { clearTimeout(timer); controller.abort() }
  }, [quoteEmail, plan, price, couponCode, inviteCode, useNewcomer, rewardCents, hasActivityDiscount, key, onChange, requestKey, validEmail])

  function recheck(update?: () => void) {
    onChange({ key, quote: null })
    update?.()
    setRevision(value => value + 1)
  }
  return <section className="member-promotion" aria-label="邀请与奖励优惠"><h3>邀请与奖励优惠</h3>
    {invitationNotice&&<p>{invitationNotice}</p>}
    {!inviteCode&&<p>会员登录后可使用累计奖励。游客可直接购买，无需注册。</p>}
    {eligibility?.newcomerEligible&&<label><input type="checkbox" checked={useNewcomer} disabled={!!couponCode||loading} onChange={e=>recheck(()=>{setNewcomer(e.target.checked);setSpend('0')})}/>本次使用新人优惠，立减 ¥5.00</label>}
    {!!eligibility?.availableCents&&<><label><input type="checkbox" checked={rewardCents>0} disabled={!!couponCode||loading} onChange={e=>recheck(()=>{setNewcomer(false);setSpend(e.target.checked?(Math.min(eligibility.availableCents,Math.round(price*100))/100).toFixed(2):'0')})}/>使用奖励抵扣，可用 ¥{(eligibility.availableCents/100).toFixed(2)}</label>{rewardCents>0&&<><label htmlFor="member-spend">本次抵扣金额（元）</label><Input id="member-spend" type="number" inputMode="decimal" min="0" step="0.01" max={Math.min(eligibility.availableCents,Math.round(price*100))/100} value={spend} onChange={e=>recheck(()=>setSpend(e.target.value))}/></>}</>}
    {couponCode&&<p>已选择普通优惠码；新人优惠和奖励抵扣暂不同时使用，邀请来源仍会保存。</p>}
    {quote&&<dl><div><dt>商品原价</dt><dd>¥{(quote.originalCents/100).toFixed(2)}</dd></div>{quote.newcomerCents>0&&<div><dt>新人优惠</dt><dd>−¥5.00</dd></div>}{quote.rewardCents>0&&<div><dt>奖励抵扣</dt><dd>−¥{(quote.rewardCents/100).toFixed(2)}</dd></div>}{quote.otherCents>0&&<div><dt>优惠码减免</dt><dd>−¥{(quote.otherCents/100).toFixed(2)}</dd></div>}<div><dt>实际应付</dt><dd><strong>¥{(quote.cashCents/100).toFixed(2)}</strong></dd></div></dl>}
    {quote?.procurementStatus==='awaiting_supplier' ? <p><strong>确认后锁定优惠，暂不付款或充值。</strong> 供货确认前可在订单中取消，释放占用的优惠。</p> : quote?.reviewStatus==='required' && <p>此优惠订单需人工审核后继续付款，你可以在订单中查看进度或取消。</p>}
    {loading&&<p role="status">{inviteCode&&!eligibility ? '正在核对邀请来源…' : '正在核对本次优惠…'}</p>}
    {error&&<><p role="alert">{error}</p><div className="member-hold-actions">
      <Button type="button" size="sm" variant="outline" onClick={()=>recheck()}>重试优惠核对</Button>
      {hasActivityDiscount&&<Button type="button" size="sm" variant="ghost" onClick={()=>recheck(()=>{setNewcomer(false);setSpend('0')})}>取消本次活动优惠</Button>}
    </div></>}
  </section>
}

export function PromotionPending({order,onUpdated}: {order: ServerOrder; onUpdated?: () => void}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  async function cancel(){if(busy)return;setBusy(true);setError('');try{await api(`/api/orders/${order.id}/promotion-cancel`,{version:order.version});onUpdated?.()}catch(e){setError(errorMessage(e))}finally{setBusy(false)}}
  return <section className="member-hold" aria-label="优惠订单处理进度"><h3>{order.status==='cancelled'?'订单已取消':'订单待处理'}</h3><p>{order.promotion?.message}</p><div className="member-promotion"><dl><div><dt>商品原价</dt><dd>¥{((order.promotion?.originalCents??0)/100).toFixed(2)}</dd></div><div><dt>本次奖励抵扣</dt><dd>¥{((order.promotion?.rewardCents??0)/100).toFixed(2)}</dd></div><div><dt>实际应付</dt><dd>¥{order.price.toFixed(2)}</dd></div></dl></div><p>以订单中的实际付款和充值进度为准；审核通过后仍需确认供货及交付。</p>{error&&<p role="alert">{error}</p>}<div className="member-hold-actions"><Button variant="outline" disabled={busy} onClick={onUpdated}>刷新进度</Button>{order.status==='pending'&&order.paymentStatus==='unpaid'&&<Button variant="ghost" disabled={busy} onClick={()=>void cancel()}>{busy?'正在取消…':'取消订单，释放优惠'}</Button>}</div></section>
}
