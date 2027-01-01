"""Browser adapters for the selected pure Python functions exported by build_pages."""
import json
import re
from calendar import monthrange
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal as D
from types import SimpleNamespace as NS
from math import sqrt
from urllib.parse import quote
from statistics import mean

def visible(rows, day):
    return [r for r in rows if r["published"] <= day.isoformat()]

reports = NS(visible=lambda day: visible(data["reports"],day))
relations = NS(visible=lambda day: {k:r for k,r in data["contracts"].items() if r["published"]<=day.isoformat()})

def related(q,day):
    if q["metric"]!="출하" or q["scope"]!="연결" or q["end"] not in (None,"2024-09-30"):
        return []
    return visible(data["quotes"].get(q["product"] or "all",[]),day)

ir_history = NS(related=related)

def lookup(q,day):
    if not (q["forecast_only"] or q["unsupported"] or q["ambiguous"]) and q["scope"]=="연결" and q["end"]=="2024-09-30" and q["preferred"]=="3개월":
        row=data["release"].get(q["metric"])
        if row and row["published"]<=day.isoformat():
            return row

release = NS(lookup=lookup)
quarter_costs = NS(history=lambda day: visible(data["quarters"],day))
cash_purchases = NS(reviewed=lambda: data['purchases'])
db=None

def search(db,q,day):
    if q["ambiguous"] or q["unsupported"] or q.get("inventory_unmatched") or q.get("forecast_only"):
        return []
    return [r for r in visible(data["facts"],day) if r["metric"]==q["metric"] and r["scope"]==q["scope"] and (not q["end"] or r["end"]==q["end"])]

def connect(row):
    return row

def number(raw,lo,hi,places):
    n=D(str(raw))
    if not n.is_finite() or not lo<=n<=hi or n.normalize().as_tuple().exponent < -places:
        raise ValueError("입력 범위 및 소수 자릿수를 확인하세요.")
    return n if places else int(n)

def Scenario(day,**values):
    return NS(day=day,**{k:number(values.get(k,0),*limits) for k,limits in ranges.items()})

def run_browser(path,payload):
    params=json.loads(payload)
    if path=="/scenario/review":
        if not isinstance(params,dict):
            raise ValueError("가정 항목을 확인하세요.")
        day=review_date(params.pop("day",None))
        cutoff=review_date(params.pop("review_day",None))
        if cutoff<day or set(params)-set(ranges):
            raise ValueError("실적 확인일과 가정 항목을 확인하세요.")
        req=Scenario(day,**params)
        ds=data["base"]["ds"]
        if not visible([ds],day):
            return dict(available=False)
        if [r for r in reports.visible(day) if r["id"]=="ds"]!=[ds]:
            raise ValueError("모형 기준 보고서 불일치")
        model=calculate(ds,data["base"]["previous"],req)
        rows=quarter_costs.history(cutoff) if cutoff>=date(2024,11,14) else []
        outcome=scenario_review(model,cutoff,rows)
        return dict(available=True,sales_outcome=sales_outcome(model,outcome),**outcome)
    day=date.fromisoformat(params.pop("day"))
    if path=="/preliminary":
        basis=params.get("basis","collected")
        return preliminary_result(day,basis,data["preliminary"],interim_result(day,basis,data["interim"]))
    if path=="/interim":
        return interim_result(day, params.get("basis","collected"), data["interim"])
    if path=="/evidence/search":
        docs=[doc for doc in data["sources"] if doc["available"]<=day.isoformat()]
        direct=filing_search(day,params["text"],params.get("issuer",""),sorted({doc["issuer"] for doc in docs}))
        if direct is not None:
            return direct
        scoped=reviewed_scope(docs,params["text"])
        return dict(mode="bm25",items=review_candidates(rank_sources(scoped,params["text"],day.isoformat(),params.get("issuer","")),params["text"]),
                    issuers=sorted({doc["issuer"] for doc in docs}))
    if path=="/query":
        answers=NS(**{**defaults,**params.get("answers",{})})
        return query(NS(day=day,scope=params.get("scope","연결"),text=params["text"],answers=answers))
    if path in ("/quarters/cash","/quarters/cash-review"):
        q=params.get("anchor_q")
        review=path=="/quarters/cash-review"
        include=params.pop("include_interim",False) if review else False
        keys={"anchor_q","review_day","horizon"} if review else {"anchor_q"}
        if set(params)!=keys or not isinstance(q,str) or not re.fullmatch(r"[0-9]{4}Q[1-4]",q):
            raise ValueError("기준 분기를 확인하세요.")
        if review and not isinstance(params["review_day"],str):
            raise ValueError("결과 확인일을 확인하세요.")
        cutoff=date.fromisoformat(params["review_day"]) if review else day
        rows=visible(data["quarters"],cutoff)
        payments=derive_payments(rows,visible(data["purchases"],cutoff))
        if review:
            return cash_review(rows,payments,day,q,cutoff,params["horizon"],review_statements(cutoff,include))
        return cash_anchor(rows,payments,day,q)
    if path in ("/quarters/scenario","/quarters/compare","/quarters/investment"):
        if path=="/quarters/investment":
            include=params.pop("include_interim",False)
            stamp=params.pop("review_day",None)
            if type(include) is not bool or (include and stamp is None):
                raise ValueError("추가 공시 사용 여부와 결과 확인일을 확인하세요.")
            if stamp is not None and not isinstance(stamp,str):
                raise ValueError("결과 확인일을 확인하세요.")
            review_day=date.fromisoformat(stamp) if stamp is not None else None
            if review_day and review_day<day:
                raise ValueError("결과 확인일은 모의 기준일 이후로 지정하세요.")
            raw=params.pop("case",None)
            first=params.pop("first_quarter",None)
            confirmed=params.pop("incremental_only",False)
            if not isinstance(raw,dict) or set(raw)!=set(cap_ranges)|{"day"}:
                raise ValueError("투자 가정 항목을 확인하세요.")
            if not isinstance(raw["day"],str) or not isinstance(first,str) or not re.fullmatch(r"[0-9]{4}Q[1-4]",first):
                raise ValueError("투자 기준일과 첫 분기를 확인하세요.")
            case=NS(day=date.fromisoformat(raw["day"]),**{k:number(raw[k],*v) for k,v in cap_ranges.items()})
            validate_schedule(case)
        if path=="/quarters/compare":
            review_day=date.fromisoformat(params.pop("review_day",""))
            include=params.pop("include_interim",False)
        limits={"price_pct":(-100,500,4),"volume_pct":(-100,500,4),
                "cost_pp":(-100,100,4),"sga_delta":(-100000000,100000000,3)}
        steps=params.get("steps")
        if set(params)!={"steps"} or not isinstance(steps,list) or not 1<=len(steps)<=4:
            raise ValueError("1~4개 분기를 지정하세요.")
        if any(not isinstance(s,dict) or set(s)!=set(limits) for s in steps):
            raise ValueError("모든 가정을 입력하세요.")
        values=[{k:number(s[k],*v) for k,v in limits.items()} for s in steps]
        if path=="/quarters/compare":
            return compare_path(data["quarters"],day,values,review_day,review_statements(review_day,include),known_preliminary(day,include))
        result=project(data["quarters"],day,values)
        if path=="/quarters/investment" and result["available"]:
            result=combine_investment(result,case,first,confirmed,simulate(case))
            result["bridge"]=investment_bridge(result)
            if review_day:
                comparison=compare_path(data["quarters"],day,values,review_day,review_statements(review_day,include),known_preliminary(day,include))
                result["review"]=review_investment(result,comparison)
        return result
    if path=="/reports/review":
        comparison=run_browser("/reports/bridge",payload)
        return broker_review(day,comparison,data["quarters"])
    if path=="/reports/bridge":
        sources=reports.visible(day)
        ds=[r for r in sources if r["id"]=="ds"]
        kyobo=[r for r in sources if r["id"]=="kyobo"]
        if len(ds)!=1 or len(kyobo)!=1:
            return dict(available=False)
        if ds[0]!=data["base"]["ds"]:
            raise ValueError("모형 기준 보고서 불일치")
        return broker_bridge(day,ds[0],data["base"]["previous"],kyobo[0])
    if path=="/scenario":
        if not visible([data["base"]["ds"]],day):
            return {"available":False}
        product=calculate(data["base"]["ds"],data["base"]["previous"],Scenario(day,**params))
        return dict(available=True,sales_check=sales_reconciliation(product),**product)
    if path=="/prediction":
        return evaluate(visible(data["quarters"],day),params.get("start"),params.get("end"))
    if path=="/investment/preview":
        values={k:number(params[k],*limits) for k,limits in cap_ranges.items()}
        case=NS(**values)
        validate_schedule(case)
        result=simulate(case)
        return dict(details=dict(result=result,prior=None,before=0,delta=result["npv"],case=params))
    raise ValueError("미지원 요청")

def dispatch(path,payload):
    try:
        return json.dumps(run_browser(path,payload),default=lambda v:vars(v) if isinstance(v,NS) else str(v),ensure_ascii=False)
    except (ValueError, ArithmeticError) as exc:
        return json.dumps({"detail":str(exc)})


"""Deterministic candidate retrieval over reviewed excerpts, not an answer generator."""
from collections import Counter
from math import log
import re
import unicodedata

ALIASES={"블랙웰":"blackwell","디램":"dram","d램":"dram","낸드":"nand","마이크론":"micron","엔비디아":"nvidia",
         "삼성전자":"samsung","tc본더":"tc bonder","본더":"bonder","판매단가":"asp",
         "평균판매가격":"asp","출하량":"출하","설비투자":"capex","노광장비":"duv"}


def tokens(text):
    text=unicodedata.normalize("NFKC",text).casefold()
    for key,value in ALIASES.items():
        text=text.replace(key,value)
    terms=[]
    for word in re.findall(r"[가-힣]+|[a-z]+[0-9]*[a-z]*|[0-9]+",text):
        if len(word)>1 and "가"<=word[0]<="힣":
            terms.extend(word[i:i+2] for i in range(len(word)-1))
        elif len(word)>1 or word.isdigit():
            terms.append(word)
    return terms


def broker_request(text):
    """Match explicit report fields. Leave unscoped and actual-result queries alone."""
    q=unicodedata.normalize("NFKC",text).casefold()
    if re.search(r"삼성|samsung|ds\s*부문",q):
        return None
    brokers=set()
    if re.search(r"(?<![a-z0-9])ds(?![a-z0-9])|디에스\s*(?:투자\s*)?증권",q):
        brokers.add("DS투자증권")
    if "교보" in q:
        brokers.add("교보증권")
    q=compact(q)
    products={name for name,pattern in (("DRAM","dram|디램|d램"),("NAND","nand|낸드"),("기타","기타매출"))
              if re.search(pattern,q)}
    previous=bool(re.search("직전분기|전분기|지난분기|전기매출|이전분기",q))
    if not (brokers or (previous and products)) or re.search("확정|실제|실적발표",q):
        return None
    metrics={name for name,pattern in (
        ("매출",r"매출(?!원가|총이익)|revenue"),("영업이익",r"영업(?:이익(?!률)|익)"),
        ("출하","출하|물량|shipment"),("ASP","asp|판매단가|평균판매가격"),
        ("환율","환율|원달러|달러당원화")) if re.search(pattern,q)}
    if not metrics:
        return None
    return brokers,products,metrics,previous,period_tags(q)


def field_match(row,request):
    if not request or not row["kind"].startswith("증권사"):
        return False
    brokers,products,metrics,previous,requested=request
    if brokers and row["issuer"] not in brokers:
        return False
    title=row["title"].split()
    covered=period_tags(compact(row["kind"]))
    if any(not wanted.issubset(found) for wanted,found in zip(requested,covered)):
        return False
    if not title or previous and "전기 기준" not in row["kind"]:
        return False
    if not previous and not requested[1] and "전기 기준" in row["kind"]:
        return False
    if title[-1].removeprefix("전기") not in metrics:
        return False
    product=set(title)&{"DRAM","NAND","기타"}
    return bool(products&product) if products else not product


def rank(candidates,text,day,issuer="",limit=5):
    # Compute frequencies only within the same historical information set.
    docs=[r for r in candidates if r["available"]<=day and (not issuer or r["issuer"]==issuer)]
    query=set(tokens(text))
    if not docs or not query:
        return []
    request=broker_request(text)
    bows=[Counter(tokens(" ".join(r[k] for k in ("issuer","kind","title","excerpt")))) for r in docs]
    freq=Counter(t for bow in bows for t in bow.keys())
    mean=sum(sum(b.values()) for b in bows)/len(bows) or 1
    results=[]
    for doc,bow in zip(docs,bows):
        matches=sorted(query.intersection(bow))
        if not any(not term.isdigit() for term in matches):
            continue
        norm=1.2*(0.25+0.75*sum(bow.values())/mean)
        score=sum(log(1+(len(docs)-freq[t]+0.5)/(freq[t]+0.5))*2.2*bow[t]/(bow[t]+norm) for t in matches)
        results.append(dict(doc,score=round(score,6),matches=matches))
    return sorted(results,key=lambda r:(not field_match(r,request),-r["score"],r["key"]))[:limit]


# These checks explain possible mismatches. They never establish a fact.
COMPANIES = {
    "SK하이닉스":r"하이닉스|hynix|000660",
    "삼성전자":r"삼성전자|samsung|005930",
    "한미반도체":r"한미반도체|042700",
    "마이크론":r"마이크론|micron",
    "엔비디아":r"엔비디아|nvidia",
}
MEASURES = {
    "영업이익률":r"영업이익률|영업마진|operatingmargin",
    "영업이익":r"영업이익(?!률)|영업손익",
    "매출":r"매출(?!원가)|revenue",
    "매출원가":r"매출원가|cogs",
    "평균판매가격":r"평균판매가격|판매단가|asp",
    "출하":r"출하|물량|shipment",
    "배당":r"배당|dividend",
    "인원":r"임직원|직원수|종업원|headcount",
    "환율":r"환율|달러당원화",
    "수출":r"수출|exports?",
    "재고":r"재고|inventory",
}


def compact(text):
    return re.sub(r"\s+","",unicodedata.normalize("NFKC",text).casefold())


def period_tags(text):
    years=set(re.findall(r"(?<!\d)20\d\d(?!\d)",text))
    quarters=set(re.findall(r"(?<!\d)([1-4])분기",text))
    for q,y in re.findall(r"(?<!\d)([1-4])q((?:20)?\d\d)?(?!\d)",text):
        quarters.add(q)
        if y:
            years.add(y if len(y)==4 else "20"+y)
    quarters.update(re.findall(r"q([1-4])(?!\d)",text))
    years.update("20"+y for y in re.findall(r"(?<!\d)(\d{2})(?=년|q[1-4](?!\d))",text))
    return years,quarters


def topic_scope(docs,text):
    """Require specific supporting fields in one reviewed record."""
    q=compact(text)
    phone=bool(re.search(r"(?:전화|연락|직통|내선|사무실|대표전화|담당자)번호|전화문의|"
                         r"(?:사무실|대표|문의|담당자)전화|phonenumber|officephone",q))
    incident=r"(?:안전사고|산업재해|산재(?=발생|건수|율|통계)|중대재해|인명사고|작업장사고|workplaceaccident)"
    safety=re.search(incident,q)
    if safety:
        incident=r"(?:산업재해|산재)" if safety[0] in ("산업재해","산재") else re.escape(safety[0])
    counts=safety and re.search(r"건수|몇건|횟수|몇회|발생수|사고수|사례수",q)
    monthly=safety and re.search(r"월별|매월|월간|달마다",q)
    email=bool(re.search(r"이메일|메일주소|e-?mail",q))
    contact=phone or email or re.search(r"연락처|문의처|contactdetails",q)
    usage=re.search(r"소비량|사용량|소모량|취수량|배출량|consumption",q)
    resources=[p for p in (r"초순수|ultrapurewater|upw",r"전력|전기량|electricity",
                            r"용수|물사용|(?<!ultrapure)water",r"온실가스|탄소|co2") if re.search(p,q)]
    segments=[]
    if re.search(r"부문|사업부|사업별|segment",q):
        aliases=(r"dram|디램|d램",r"nand|낸드",r"스마트폰|smartphone",r"파운드리|foundry",
                 r"디스플레이|display",r"메모리|memory",r"시스템반도체|systemlsi")
        segments=[p for p in aliases if re.search(p,q)]
        if re.search("메모리|memory",q):
            segments.extend(aliases[:2])
        if not segments:
            segments=[re.escape(s) for s in re.findall(r"([a-z0-9가-힣]{2,})\s*(?:부문|사업부)",text.casefold())
                      if s not in ("전체","전사","모든","각각","주요")]
    if not (contact or safety or usage or segments):
        return docs
    companies=[p for p in COMPANIES.values() if re.search(p,q)]
    metric_query=q.replace("영업익","영업이익").replace("평균판매단가","평균판매가격")
    measures=[p for p in MEASURES.values() if re.search(p,metric_query)]
    def relevant(row):
        body=compact(row["title"]+" "+row["excerpt"])
        if companies and not any(re.search(p,compact(row["issuer"])+body) for p in companies):
            return False
        if safety:
            if not re.search(incident,body):
                return False
            if counts and not re.search(incident+r"(?:는|가|의)?(?:발생)?(?:건수|횟수)?[:=]?(?:총)?"
                                        r"(?:\d+(?:건|회)|없음|발생하지않)",body):
                return False
            if monthly and not re.search(r"월별|매월|월간|달마다",body):
                return False
        if contact:
            number=re.search(r"(?<!\d)0\d{1,3}[-.)]\s*\d{3,4}-\d{4}(?!\d)",row["excerpt"])
            if number and not re.search(r"문의|연락|전화|직통|사무실|담당자|대표번호|tel|phone",body):
                number=None
            address=re.search(r"[\w.+-]+@[\w.-]+\.[a-z]{2,}",body)
            if (phone and not number) or (email and not address) or not (number or address):
                return False
        if usage:
            if resources and not all(re.search(p,body) for p in resources):
                return False
            if not re.search(r"소비량|사용량|소모량|취수량|배출량|consumption|[0-9](?:[kmgt]?wh|m3|톤)",body):
                return False
        if segments and not any(re.search(p,body) for p in segments):
            return False
        return not segments or not measures or any(re.search(p,body) for p in measures)
    return [row for row in docs if relevant(row)]


def reviewed_scope(docs,text):
    """Apply topic and earnings-release constraints before lexical or semantic search."""
    q=compact(text)
    docs=topic_scope(docs,text)
    if not re.search(r"실적발표|결산발표|earningsrelease|financialresults",q):
        return docs
    if re.search(r"발표(?:이?전(?!문|체)|에앞서)|발표대비|전망과|추정치와",q):
        return docs
    companies=[pattern for pattern in COMPANIES.values() if re.search(pattern,q)]
    periods=period_tags(q)
    scoped=[]
    for row in docs:
        if row["kind"]!="회사 실적 발표" and not (
            row["kind"]=="해외 기업 발표" and re.search(r"매출|영업이익",row["title"])
        ):
            continue
        if companies and not any(re.search(p,compact(row["issuer"])) for p in companies):
            continue
        # Use the reported fiscal period, never the date the announcement was posted.
        covered=period_tags(compact(row["title"]))
        if any(not wanted.issubset(actual) for wanted,actual in zip(periods,covered)):
            continue
        scoped.append(row)
    return scoped


def review_candidates(items,text):
    query=compact(text)
    requested=period_tags(query)
    results=[]
    words=set(tokens(text))
    for row in items:
        flags=[]
        content=compact(" ".join(row[k] for k in ("issuer","title","excerpt","kind")))
        for label,patterns in (("기업",COMPANIES),("지표",MEASURES)):
            absent=[name for name,pattern in patterns.items()
                    if re.search(pattern,query) and not re.search(pattern,content)]
            if absent:
                flags.append(label+" 직접 근거 미확인 · "+", ".join(absent))
        # Never infer the target fiscal period from the publication timestamp.
        covered=period_tags(compact(row["title"]+" "+row["kind"]))
        if any(not expected.issubset(found) for expected,found in zip(requested,covered)):
            flags.append("요청 연도 또는 분기 미확인")
        if re.search("확정|실제|실적발표",query) and "증권사" in row["kind"]:
            flags.append("증권사 자료 · 회사 확정치로 사용 불가")
        if not row.get("matches"):
            flags.append("어휘 상위 후보 외 · 의미 검색 자료")
        elif len(words)>=3 and len(set(row["matches"]))/len(words)<0.35:
            flags.append("검색어 일부만 일치")
        results.append(dict(row,cautions=flags,automatic_use=False))
    return results


rank_sources=rank

def periods(text):
    """Read compact fiscal labels before looking for standalone quarter digits."""
    raw = text.lower()
    years = []
    quarters = []

    def pair(m):
        year = m.group('prefix') or m.group('suffix')
        years.append(int(year) if len(year) == 4 else 2000 + int(year))
        quarters.append(int(m.group('q') or m.group('number')))
        return ' '
    raw = re.sub('(?<!\\d)(?:(?P<prefix>(?:20)?\\d\\d)년?\\s*q(?P<q>[1-4])|(?P<number>[1-4])q\\s*(?P<suffix>(?:20)?\\d\\d))(?!\\d)', pair, raw)

    def trailing_year(m):
        year = m.group(2)
        years.append(int(year) if len(year) == 4 else 2000 + int(year))
        quarters.append(int(m.group(1)))
        return ' '
    raw = re.sub('(?<![a-z0-9])q([1-4])\\s+(?:fy\\s*)?((?:20)?\\d\\d)(?!\\d|개월|월|일|%|억|원)', trailing_year, raw)
    years.extend((int(y) for y in re.findall('(?<!\\d)(20\\d\\d)(?!\\d)', raw)))
    raw = re.sub('(?<!\\d)20\\d\\d(?!\\d)', ' ', raw)
    years.extend((2000 + int(y) for y in re.findall('(?<!\\d)(\\d\\d)년', raw)))
    for a, b in re.findall('(?<!\\d)([1-4])\\s*(?:분기|q)|q\\s*([1-4])(?!\\d)', raw):
        quarters.append(int(a or b))
    return (years, quarters)

def financial_wording(text, stock):
    """Positive vocabulary for the HTML, earnings release and report paths.

    Consume once from left to right. Unknown qualifiers must not inherit the
    default issuer. Avoid nested regex repetition over free-form memo text.
    """
    text = re.sub('(?:얼마나?(?:나왔|됐|되었)(?:나요|습니까|죠)|(?:설명|확인|정리|조회)(?:해주시겠어요|해주세요|부탁드립니다|부탁합니다)|궁금합니다|궁금해요|뭔지요|어떻게되나요|어떻게됩니까|짚어보죠|보죠|여쭙습니다|알려주시겠어요|보고싶어요|짚어주세요)[.?,？]*$', '', text)
    if stock:
        text = re.sub('(연결|별도|개별)재무제표상', '\\1', text)
        text = text.replace('장부가액', '장부가')
        text = re.sub('(고객사?|거래처)보유(?=재고)', '\\1', text)
        text = re.sub('(?<=재고)(?:가|는)?소진이(?:빨라졌|늘었)다는(?:게|건)(?=고객|거래처)', '정상화', text)
        text = re.sub('(고객사?|거래처)창고(?:의)?기준(?:입니까|인가요|이죠)[?？.]*$', '\\1', text)
        text = re.sub('(?<=재고)(?:가|는)?(?:줄었|감소했)다면생산(?:량)?을얼마나(?:낮춘|줄인)겁니까[?？.]*$', '감소', text)
        text = re.sub('(?<=재고)(?:가|는)?(?:부담(?:이|은)?완화|소진|가벼워졌)(?:가|이|은|는|다는건)?', '정상화', text)
        text = re.sub('(?<=정상화)(?:평가손실(?:축소|감소)|생산조절|감산)(?:와|과)?(?:관계가있습니까|때문인가요|덕분입니까|영향인가요)[?？.]*$', '', text)
        text = re.sub('(?<=고객)창고(?:얘기|이야기)?(?:입니다)?[?？.]*$', '', text)
    else:
        text = re.sub('(?<=영업이익)(?:에|중)(?:특이|일회성|비경상)비용(?:이|도)?(?:들어갔|포함됐|있었)(?:나요|습니까)[?？.]*$', '', text)
        text = re.sub('(?<=매출)(?:액)?(?:발표(?:숫자|수치)|발표액)에서(?:가격|물량|단가)효과가얼마나(?:됩니까|되나요)[?？.]*$', '', text)
        text = re.sub('(?<=영업이익)(?:증가|감소|변동)(?:원인|배경)(?:이|은)?(?:뭐죠|뭔가요|무엇인가요)[?？.]*$', '', text)
        text = re.sub('(전망|추정|예상)치?(?:의|산출에쓴)?(?:핵심)?가정(?:부터확인하죠|이뭔가요|은무엇인가요)[?？.]*$', '\\1', text)
        text = re.sub('잠정실적(?:이|은)?나왔(?:습니까|나요)[?？.]*$', '실적', text)
        text = re.sub('(?<=매출)(?:액)?(?:은|는)?(?:(?:물량|가격)이|단가가)이끈건가요[?？.]*$', '', text)
        text = re.sub('(?<=영업이익)(?:을볼때|에|중)?(?:비경상|일회성)(?:요인|항목)(?:이|은)?(?:있었나요|있나요|있었습니까)[?？.]*$', '', text)
    text = re.sub('무엇인가요[.?,？]*$', '', text)
    pattern = 'sk하이닉스|하이닉스|skhynix|000660|연결|별도(?:로잡힌)?|개별|전사|기준(?:으로)?|공시|실제|발표(?:[액치]|한)?|확정|실적|이번|직전|지난해|지난|작년|재작년|올해|금년|분기말|분기까지(?=누계|누적)|분기|기말|누적(?:으로)?|누계로?|당분기|3개월|(?:fy)?(?:20)?[0-9]{2}년?|[1-4]q|q[1-4]|[1-4](?=분기)|fy(?=[0-9])|계획이아닌|목표가아닌|계획말고|목표말고|수준|금액|얼마(?:였나요|인가요|였습니까|입니까|야)?|수치|규모|볼까요|확인|조회|검토|부탁합니다|부탁드립니다|알고|싶습니다|하고|합니다|해주세요|보여주세요|알려주세요|입니다|했습니다|됐습니다|었습니다|었어요|었다고|어요|다고|들었습니다|[은는이가의을를요말.?,？]'
    if stock:
        pattern += '|재고자산|재고|인벤토리|inventory|장부금액|장부가|잔액|자사|당사|우리회사|고객사?|거래처|수량|물량|개수|정상화|증가|감소|늘|줄|출하|와|과'
    else:
        pattern += '|(?:포괄)?손익계산서(?:에서|상)?|(?:매출원가|매출액?|외형|revenue|sales|cogs|판관비|판매비와관리비|영업이익|영업손익)만?|operatingprofit|전망치?|예상치?|추정치?|forecast|estimate|e(?=매출|영업|판관|revenue|sales)|변동|반등|늘어난|줄어든|주된|추이|배경|요인|전제|동인'
        if re.search('전망|추정|예상|forecast|estimate', text):
            pattern += '|교보증권|ds투자증권'
    token = re.compile(pattern)
    return recognized_tokens(text, token)

def loss_wording(text):
    """Ask for the signed operating result, never infer a loss from the question."""
    if not re.search('영업\\s*손실', text):
        return (text, False)
    return (re.sub('영업\\s*손실(?:\\s*규모)?', '영업손익', text), True)

def quarter_phrasing(text):
    """Keep an explicit year and distinguish quarter-only flows, YTD flows and balances."""
    year = '(?<!\\d)((?:20)?2[1-6]년)\\s*'
    text = re.sub(year + '첫\\s*분기', '\\1 1분기', text)
    text = re.sub(year + '마지막\\s*분기', '\\1 4분기', text)
    if not re.search('(?<!\\d)(?:20)?2[1-6]\\s*년?\\s*(?:[1-4]\\s*분기|[qQ][1-4])', text):
        return text
    quarter = '([1-4]\\s*분기|[qQ][1-4])'
    text = re.sub(quarter + '에(?=\\s|$)', '\\1 ', text)
    text = re.sub('(하이닉스)가\\s+(?=(?:20)?2[1-6]년)', '\\1 ', text)
    text = re.sub('(재고(?:자산)?)\\s*잔액(?=\\s|[은는이가을를?？.]|$)', '\\1 금액', text)
    if re.search('재고|인벤토리|inventory', text, re.I):
        return text
    text = re.sub(quarter + '\\s*까지\\s*(?:쌓인\\s*)?(?=누적|누계)', '\\1 ', text)
    text = re.sub('(누적|누계)(?:으로|로)(?=\\s|$)', '\\1 ', text)
    text = re.sub(quarter + '만(?:\\s*떼어\\s*보면)?(?=\\s|$)', '\\1 3개월 ', text)
    text = re.sub('(?<!\\d)(?:석\\s*달|세\\s*개월|3\\s*개월)\\s*(?:간|동안)(?=\\s|$)', '3개월 ', text)
    text = re.sub('(분기)\\s+올린\\s+(?=매출|영업이익)', '\\1 ', text)
    return text

def amount_wording(text):
    """Remove a complete question ending only after a dated financial field."""
    if not re.search('(?:[1-4]\\s*분기|[1-4]\\s*q|q\\s*[1-4])', text, re.I):
        return text
    text = re.sub('(판관비|판매비와\\s*관리비)\\s*합계(?=\\s|[은는이가을를?？.]|$)', '\\1', text)
    text = re.sub('(판관비|판매비와\\s*관리비|영업이익|매출액?|매출원가)만\\s*따로(?=\\s*(?:알려|보여|확인))', '\\1 ', text)
    text = re.sub('(영업이익|매출액?)(?:을|를)?\\s*얼마(?:나)?\\s*냈(?:어요|나요|습니까|죠)[?？.!]*\\s*$', '\\1', text)
    if '잠정' in text:
        text = re.sub('(매출액?|영업이익)\\s*발표\\s*(?:수치|금액)(?=\\s|[은는이가을를?？.]|$)', '\\1', text)
    field = '(?:매출원가|매출액?|영업이익|영업손익|판관비|판매비와\\s*관리비|재고(?:자산)?(?:\\s*금액)?|지급액|지출액|지급금액|현금유출액?|누적|누계|당분기|3개월)'
    request = '(?:얼마(?:(?:나\\s*(?:됐|나왔|되었)|였|이|로\\s*나왔)?(?:죠|나요|습니까)|예요|였어요)|얼마였는지\\s*궁금(?:해요|합니다)|궁금(?:해요|합니다)|어떻게\\s*되(?:죠|나요|는지요)|확인\\s*(?:부탁(?:해요|드립니다|합니다)|해\\s*(?:주세요|줘요?))|(?:알려|보여|짚어)\\s*(?:주시겠어요|줄래요|주세요|줘요?)|보고\\s*싶어요)'
    return re.sub('(' + field + ')\\s*(?:[은는]|(?:[은는이가을를]\\s*)?(?:(?:좀\\s*)?' + request + '|요))[?？.!]*\\s*$', '\\1', text)

def financial_phrasing(text):
    """Normalize explicit calendar quarters and unambiguous income wording."""
    text = amount_wording(quarter_phrasing(text))
    if re.search('재고|인벤토리|inventory', text, re.I):
        return re.sub('(?<![\\d.])(0?[369]|12)\\s*월\\s*말(?!\\s*(?:고|부터|까지|경))', lambda m: f'{int(m[1]) // 3}분기 말', text)
    if not re.search('매출|판관비|영업이익|영업익|영업손익|판매비와관리비|revenue|sales|cogs', text, re.I):
        return text

    def calendar_span(m):
        first, last = (int(m[1]), int(m[2]))
        if first == 1 and last in (6, 9, 12):
            return f'{last // 3}분기 누적'
        if first not in (1, 4, 7, 10) or last != first + 2:
            return m[0]
        return f'{last // 3}분기 3개월'
    text = re.sub('(?<![0-9.])(\\d{1,2})\\s*월?\\s*[~∼〜–-]\\s*(\\d{1,2})\\s*월(?!\\s*별)(?:\\s*까지)?', calendar_span, text)
    text = re.sub('(?<![\\d.])(\\d{1,2})\\s*월\\s*(?:부터|에서)\\s*(\\d{1,2})\\s*월\\s*까지', calendar_span, text)
    text = re.sub('석\\s*달|세\\s*개월', '3개월', text)
    text = re.sub('영업익(?![률율])', '영업이익', text)
    text = re.sub('본사\\s*(?=별도)', '', text)
    if len(re.findall('말고|아닌', text)) > 1:
        return text
    text = re.sub('(?:누적|누계)(?:이|가)?\\s*(?:말고|아닌)\\s*(?:당분기|분기만|3개월)(?:만)?', '3개월', text)
    text = re.sub('(?:당분기|3개월)(?:이|가)?\\s*(?:말고|아닌)\\s*(누적|누계)(?:만)?', '\\1', text)
    return text

def forecast_comparison(s, scope):
    """Accept one dated flow and an explicit request for an estimate gap."""
    if scope != '연결' and '연결' not in s:
        return False
    estimate = '(?:증권사)?(?:전망|예상|추정)치?'
    actual = '(?:실제(?:실적|치)?|실적|발표치)'
    field = '(?:매출액?|영업이익)'
    pair = f'(?:{estimate}(?:와|과|대비|대|vs){actual}|{actual}(?:와|과|대비|대|vs){estimate})'
    return bool(re.fullmatch(f'(?:sk하이닉스|하이닉스|skhynix|000660)?(?:2024년?3분기|24년3분기|2024q3|3q24|3q2024)(?:연결(?:기준)?)?(?:3개월|당분기)?(?:{field}(?:의|은|는)?{pair}|{estimate}대비실제{field}|실제{field}(?:와|과|대비){estimate})(?:의|을|를)?(?:차이|격차|비교|오차)(?:가|는|를|해)?(?:얼마(?:인가요|였나요|입니까|였습니까)?|알려줘요?|알려주세요|보여줘요?|보여주세요|줘요?|주세요)?[.?!？]*', s))

def recognized_tokens(text, token):
    pos = 0
    while pos < len(text):
        match = token.match(text, pos)
        if not match or match.end() == pos:
            return False
        pos = match.end()
    return True

def shipment_wording(text):
    """Require an understood issuer and context before attaching dated shipment history."""
    text = re.sub('(?:기저가어떻게되죠|에서비교대상은어느시점이죠|설명해주세요|어떤가요|어느정도였죠)[?？.]*$', '', text)
    token = re.compile('sk하이닉스|하이닉스|skhynix|000660|연결|별도|전사|기준|당사|자사|(?:20)?[0-9]{2}년?|[1-4]분기|[1-4]q|q[1-4]|이번분기|직전분기|지난분기|작년|올해|지난해|dram|디램|d램|nand|낸드플래시|낸드|비트|메모리|출하|물량|수량|량|계획|가이던스|목표|실적|실제|대비|증가|감소|성장|전망|추정|예상|어느정도|얼마나|늘었|줄었|했|됐|하나요|나요|습니까|었나요|알려주세요|알려줘|확인해주세요|얼마였나요|얼마인가요|어떻게되나요|인가요|인지|입니다|요|의|은|는|이|가|을|를|에|[?？.,()]')
    return recognized_tokens(text, token)

def equipment_wording(text):
    """Only generic delivery remarks or compatible equipment may inherit the contract."""
    token = re.compile('sk하이닉스|하이닉스|skhynix|000660|당사|자사|연결|(?:20)?[0-9]{2}년?|[1-4]분기|[1-4]q|q[1-4]|이번분기|직전분기|지난분기|작년|올해|지난해|hbm|tc본더|tcbonder|본더|장비|납기|반입|일정|발주|계약|지연|변경|공급|설치|입고|바뀌었|달라졌|늦어졌|밀렸|앞당겨졌|됐|되었|되나요|됩니다|되면|습니다|어요|나요|의|은|는|이|가|을|를|에|[?？.,()]')
    return recognized_tokens(text, token)

def interpret(text, day, scope):
    text = financial_phrasing(text)
    s = re.sub('\\s+', '', text.lower())
    has = lambda pattern: bool(re.search(pattern, s))
    compare = forecast_comparison(s, scope)
    products = [name for name, pattern in (('DRAM', 'dram|디램|d램'), ('NAND', 'nand|낸드'), ('HBM', 'hbm')) if has(pattern)]
    product = products[0] if len(products) == 1 else None
    details = set(re.findall('ssd|(?:lp|g)?ddr(?:[2-7]x?|(?![a-z0-9]))|서버용?메모리', s))
    detail = next(iter(details)).upper() if len(details) == 1 else None
    stock = has('재고|인벤토리|inventory')
    metrics = [name for name, pattern in {'재고': '재고|인벤토리|inventory', '매출': '매출(?!원가)|외형|revenue|sales', '매출원가': '매출원가|cogs', '판관비': '판관비|판매비와관리비', '영업이익': '영업이익|영업손익|operatingprofit'}.items() if has(pattern)]
    metric = metrics[0] if len(metrics) == 1 else '미등록'
    if not metrics:
        if has('장비|반입|본더') and has('납기|일정|반입|지연|발주'):
            metric = '장비'
        elif has('수주|물량.*확보|확보.*물량|확정주문|예약물량'):
            metric = '수주'
        elif has('주문|발주|오더'):
            metric = '주문'
        elif has('출하|양산|인증'):
            metric = '출하'
    qualitative = metric in ('장비', '주문', '수주', '출하')
    sales = metric == '매출'
    years, quarters = periods(text)
    year = years[0] if years else None
    offset = 1 if has('내년|차년|다음해|익년') else -1 if has('작년|지난해|전년') else 0
    if has('재작년'):
        offset = -2
    y = year or day.year + offset
    k = quarters[0] if quarters else None
    if not k and has('이번분기|직전분기|지난분기'):
        k = (day.month - 1) // 3 + 1 - int(has('직전|지난'))
        if not k:
            y, k = (y - 1, 4)
    ambiguous = sales and has('내년|차년|다음해|익년') and has('전년|지난해|작년|전기')
    volume = metric == '출하' and has('출하량|출하물량|출하수량|출하.*(?:성장|증가|감소|증감|늘었|줄었)')
    stage_only = metric == '출하' and has('첫출하|초도출하|양산|인증')
    shipment_basis = ''
    if metric == '출하' and (not stage_only):
        plan = has('출하(?:량|물량|수량)?(?:은|는|의)?계획|계획출하량|출하량.{0,12}계획(?:하고|중)')
        actual = has('실제출하|출하(?:량|물량|수량)?(?:은|는|의)?실적|실현출하량')
        volume = volume or plan or actual
        if (plan or actual) and (not has('아니|아닌|말고|인지|인가|여부|대비계획|계획대비')) and (not (has('계획') and has('실제|실적'))):
            shipment_basis = '출하 계획' if plan else '출하 실적'
    checks = s.replace('전분기대비', '') if volume else s
    checks = re.sub('직전분기(?!대비)', '직전기간', checks)
    unsupported = len(metrics) > 1 or bool(re.search('총이익|원가율|증가율|비율|이익률|회전율|삼성|전분기|상반기|하반기', checks)) or (not qualitative and bool(products)) or (len(products) > 1)
    conflict = ''
    clarification_reason = ''
    issuer_conflict = False
    other_company = re.search('(?<![a-z])(?:apple|intel|kioxia|sandisk|western\\s+digital|amd|mu|nvda|intc|aapl|tsm)(?![a-z])', text.lower())
    if has('한화비전|한미(?:$|와|의|는|[0-9])|[가-힣]{2,}전자(?:의|는|와|[0-9]|$)|(?:하이닉스|skhynix|000660)(?:를|는|은|을)?(?:말고|제외|대신|아닌|아니라)|(?:두회사|두기업|양사|[2-9]개사)(?:의|를)?(?:비교|합산|합계)') or (has('asml') and (metric != '미등록' or not has('계약|장비|노광기|결제|지급'))) or other_company or has('현대차|현대자동차|기아차|한미반도체|한미semi|hanmisemi|042700|samsung|sk스퀘어|sksquare|마이크론|micron|삼성|엔비디아|nvidia|tsmc|005380|005930|타사|경쟁사|다른회사|다른기업|애플|인텔(?!리전스)|키옥시아|샌디스크|웨스턴디지털|경쟁업체|경쟁기업|동종사|동종업체|타기업|타업체'):
        issuer_conflict = True
        conflict = '다른 기업의 자료를 확인하려면 어느 발행사의 어느 기간 공시를 기준으로 삼을까요?'
        clarification_reason = 'SK하이닉스 수치로 다른 기업의 실적을 대체할 수 없습니다. 비교할 기업의 공시 원문에서 연결·별도 범위를 먼저 확인해 주세요.'
    elif re.search('(?<![0-9])(?!000660)[0-9]{6}(?![0-9])', text):
        issuer_conflict = True
        conflict = '종목코드를 확인해 주세요. SK하이닉스(000660)만 지원합니다.'
        clarification_reason = '다른 종목의 실적에 SK하이닉스 자료를 대체해 사용할 수 없습니다.'
    elif has('재고(?:자산)?회전[율률]|인벤토리회전[율률]|inventoryturnover(?!days)') and (not has('회전일수|재고일수|매출채권회전')):
        conflict = '재고회전율을 확인할 기간과 산식은 무엇인가요?'
        clarification_reason = '기말 재고 잔액만으로는 기간 평균을 알 수 없습니다. 분자에 쓸 항목과 평균 재고 산정 시점, 연환산 여부를 원문에서 확인해 주세요.'
    elif has('메모리사업|메모리부문') or len(details) > 1 or (detail and (not qualitative)):
        conflict = '제품·사업부 단위 직접 근거가 없습니다. 전사 수치로 대체하지 않습니다.'
    elif metric in ('매출', '영업이익', '판관비', '매출원가') and re.search('계획|목표|예산', re.sub('계획이아닌|목표가아닌|계획말고|목표말고', '', s)):
        conflict = '회사 계획이나 목표를 실제 실적이나 증권사 추정으로 대체할 수 없습니다.'
    elif metric in ('매출', '영업이익', '판관비', '매출원가') and has('전망|예상|추정|forecast|estimate') and (not compare) and has('차이|격차|오차|비교|대비|vs'):
        conflict = '전망 대조는 2024년 3분기 SK하이닉스 연결 매출 또는 영업이익의 3개월 실적만 지원합니다.'
    elif not compare and metric in ('매출', '영업이익', '판관비', '매출원가') and has('전망|예상|추정') and has('실제|실현|확정실적|잠정실적'):
        conflict = '추정치와 실제 실적 중 먼저 확인할 자료를 지정해 주세요.'
    elif not qualitative and has('본사만|본사단독') and (not has('별도|개별')):
        conflict = '본사 한 곳의 수치를 원하시나요, 아니면 별도 재무제표의 법인 합계를 확인할까요?'
        clarification_reason = '별도 재무제표의 법인 전체 금액을 본사 한 곳의 금액으로 볼 수 없습니다.'
    elif has('연결') and has('별도|개별'):
        conflict = '연결과 별도 중 어느 범위를 조회할까요?'
    elif stock and has('누적|누계|3개월|평균|합산|연간'):
        conflict = '재고는 특정 시점의 장부금액입니다. 조회할 분기 말이나 연말을 지정해 주세요.'
    elif has('누적|누계') and has('3개월|당분기'):
        conflict = '3개월과 누적 중 어느 기간을 조회할까요?'
    elif has('직전분기|이번분기|지난분기') and (year or quarters or offset or has('올해|금년') or (len(re.findall('직전분기|이번분기|지난분기', s)) > 1)):
        conflict = '상대 분기와 다른 기간을 함께 지정할 수 없습니다.'
    elif quarters and has('연간|내후년|후년|전전년|다다음해|[1-4](?:분기|q)?[~∼〜–—-](?:q)?[1-4](?:분기|q)'):
        conflict = '하나의 분기와 연도를 지정해 주세요.'
    elif len(quarters) > 1 or len(set(years)) > 1 or (year and has('내년|차년|올해|작년|익년|지난해|전년|금년|다음해')):
        conflict = '조회할 연도와 분기를 하나만 지정해 주세요.'
    elif volume and has('실제|실적') and has('증가분|감소분|증감액|증가율|감소율|증감률|성장률'):
        conflict = '실제 출하 변화를 비교한 기간은 언제이며 고객의 최종 판매와 같은 방향인가요?'
        clarification_reason = '실제 출하 증감분을 확인할 직접 근거가 없습니다. 과거 계획이나 증권사 추정으로 대체하지 않습니다.'
    elif re.search('매출채권|매출비중|매출구성|매출액비중|이익비중|영업이익증감|재고평가|재고일수|재고자산회전|재고회전|재고주수|성장률|감소율|증감률|증가분|감소분|증감액|전년대비|전년동기|전분기대비|[0-9]월|이번달|지난달|월별|분기별(?!도)|컨센서스|가이던스|목표치', checks):
        conflict = '요청한 세부 지표나 기간의 직접 근거가 없습니다. 조회 대상을 구체화해 주세요.'
    if not conflict and (not unsupported) and (not ambiguous) and (not qualitative) and (metric != '미등록') and (stock or (y == 2024 and k in (2, 3))) and (not compare) and (not financial_wording(s, stock)):
        conflict = '기업·기간·지표를 확인할 수 없습니다. SK하이닉스의 분기와 지표만 지정해 주세요.'
    if not conflict and metric == '출하' and (y == 2024) and (k == 3) and (not stage_only) and (not detail) and (product != 'HBM') and (shipment_basis != '출하 실적') and (not shipment_wording(s)):
        conflict = '어느 기업의 어느 분기 출하 계획 또는 실적을 확인할까요?'
        clarification_reason = '기업과 출하 기준이 불분명해 SK하이닉스의 계획과 증권사 추정을 연결하지 않습니다.'
    unsupported = unsupported or bool(conflict)
    if has('별도|개별|연결'):
        scope = '별도' if has('별도|개별') else '연결'
    month = k * 3 if k else 12
    end = f'{y}-{month:02}-{monthrange(y, month)[1]}'
    if stock and (not (year or k or offset or has('올해|금년'))):
        end = None
    label = f"{y}년 {(str(k) + '분기' if k else '연간')}" if end else '공개 이력'
    if stock:
        label = (f'{y}년 {k}분기 말' if k else f'{y}년 말') if end else '검수 주석 이력 · 기간 미지정'
    owner = '고객사' if has('고객|거래처') else '자사' if has('자사|당사|우리회사') else ''
    unit = '수량' if has('수량|물량|개수') else '금액' if has('금액|장부가|장부금액') else ''
    if has('고객|거래처') and has('자사|당사|우리회사'):
        owner = ''
    if has('수량|물량|개수') and has('금액|장부가|장부금액'):
        unit = ''
    if qualitative and (not (year or k or offset or has('올해|금년'))):
        end, label = (None, '기간 미확인')
    if metric == '미등록':
        label = '기간 미확인'
    forecast_only = not compare and metric in ('매출', '영업이익', '판관비', '매출원가') and has('전망|예상|추정|[1-4]q(?:20)?\\d{2}e|q[1-4]e|forecast|estimate')
    direction = re.search('재고(?:가|는)?(?:정상화|부담(?:이|은)?완화|소진|가벼워졌)|증가|늘었|늘어|늘고|쌓였|쌓이|확대|상승|감소|줄었|줄어|줄고|축소|하락', s)
    conditional = bool(stock and direction and direction[0].startswith('재고'))
    rising = bool(stock and direction and (not conditional) and (direction[0] not in ('감소', '줄었', '줄어', '줄고', '축소', '하락')))
    trend = ('정상화' if conditional else '증가' if rising else '감소' if direction else '정상화' if '정상화' in s else '') if stock else ''
    context = {}
    if metric == '장비' and equipment_wording(s) and (scope == '연결'):
        first = f'{y:04d}-{((k - 1) * 3 + 1 if k else 1):02d}-01' if end else None
        context['equipment_window'] = [first, end]
    return dict(**context, **{'issuer_conflict': True} if issuer_conflict else {}, **{'compare_forecast': True} if compare else {}, metric=metric, inventory_trend=trend, volume=volume, shipment_basis=shipment_basis, stage_only=stage_only, forecast_only=forecast_only, conflict=conflict, rising=rising, product=product, product_detail=detail, scope=scope, end=end, label=label, ambiguous=ambiguous, unsupported=unsupported, clarification_reason=clarification_reason, owner=owner, unit=unit, preferred='누적' if has('누적|누계') else '3개월')

def recommend(q, answers, facts):

    def ask(rule, hypothesis, question, reason, choices=None):
        return dict(rule=rule, hypothesis=hypothesis, question=question, reason=reason, choices=choices or {})
    if q['unsupported'] or q['metric'] == '미등록':
        return ask('U1', '해석 보류', q.get('conflict') or '확인할 전사 지표와 기간을 알려주시겠어요?', q.get('clarification_reason') or '매출, 매출원가, 판관비, 영업이익 또는 재고 장부금액을 조회합니다. 다른 지표로 대체하지 않습니다.')
    if q['ambiguous']:
        if not answers.base:
            return ask('P1', '매출 비교 기준 미정', '올해 추정치와 전년 확정치 중 어느 매출과 비교하셨나요?', '비교 시점에 따라 기준 금액이 달라집니다. 숫자는 저장하지 않습니다.', {'base': ['올해 추정치', '전년 확정치']})
        return ask('P2', answers.base + ' 기준 · 금액 미확인', '해당 기준의 공개 출처와 연결 범위를 알려주시겠어요?', '연간 기준 자료가 없습니다. 모의 답변은 회사 가이던스로 기록하지 않습니다.')
    if q.get('forecast_only'):
        return ask('F1', '증권사 전망과 회사 발표 구분', '전망의 작성 시점과 적용 가정은 무엇인가요?', '추정치 요청에는 기준일 이전의 검수된 증권사 전망만 조회합니다.')
    if q.get('volume'):
        return ask('Q1', '출하량 계획과 실제 출하 구분', '말씀하신 출하량은 계획인가요, 실제 출하 실적인가요?', '출하량 증감만으로 생산 단계나 최종 수요를 판단할 수 없습니다.')
    if q['metric'] in ('주문', '수주', '출하', '장비'):
        return None
    if q['metric'] != '재고' and (not facts):
        return ask('S0', q['metric'] + ' 미확인', '해당 기간의 공개 실적 자료가 있나요?', '기준일에 조회 가능한 해당 기간·범위의 근거가 없습니다.')
    if q['metric'] == '매출원가':
        return ask('C1', '제조원가와 재고평가 효과 구분', '재고 평가손익을 제외한 제조원가율은 어떻게 변했나요?', '매출원가 합계만으로 수율과 평가 효과를 구분할 수 없습니다.')
    if q['metric'] == '판관비':
        return ask('C2', '반복 지출 여부 확인', '판관비 중 이번 분기에만 반영된 항목이 있나요?', '비용의 반복 여부에 따라 다음 분기 추정 기준이 달라집니다.')
    if q['metric'] == '영업이익':
        return ask('C3', '이익의 지속 가능성 검증', '영업이익에서 일회성 비용이나 환입의 영향을 구분할 수 있나요?', '보고된 영업이익만으로는 반복 가능한 이익을 판단할 수 없습니다.')
    if q['metric'] == '매출':
        return ask('S1', '가격 효과와 출하 효과 구분', '같은 제품 기준으로 판매단가와 출하량이 각각 얼마나 기여했나요?', '포괄손익계산서의 매출 합계만으로는 가격과 물량 효과를 분리할 수 없습니다.')
    owner, unit = (answers.owner or q['owner'], answers.unit or q['unit'])
    hypothesis = '재고 증가 원인 구분' if q['rising'] else '재고 정상화와 수요 회복의 관계 확인'
    if not q.get('inventory_trend'):
        hypothesis = '재고 비교 기준 확인'
    context = '공시에는 자사 장부금액이 표시됩니다. ' if facts else '조회 가능한 재고 주석이 없습니다. '
    if owner == '고객사' or unit == '수량':
        context = '자사 장부금액으로 고객사 재고나 수량을 확인할 수 없습니다. '
    choices = {}
    prompts = []
    if not owner:
        choices['owner'] = ['자사', '고객사']
        prompts.append('자사와 고객사 중 어느 쪽')
    if not unit:
        choices['unit'] = ['금액', '수량']
        prompts.append('금액과 수량 중 어느 기준')
    if choices:
        return ask('I1', hypothesis, '말씀하신 재고는 ' + ', '.join(prompts) + '인가요?', context + '발언의 대상과 측정 기준을 먼저 확인합니다.', choices)
    qty = unit == '수량'
    if not q.get('inventory_trend'):
        return ask('I8', hypothesis, f'{owner} 재고 {unit}의 비교 기준은 직전 분기 말과 전년 동기 말 중 언제인가요?', context + '비교 시점을 정하기 전에는 증감 방향과 원인을 판단할 수 없습니다.')
    if q['rising']:
        causes = ['생산 확대', '출하 둔화'] if qty else ['수량 증가', '단가 상승']
        prompt = ' 재고 수량이 늘어난 원인은 생산 확대와 출하 둔화 중 어느 쪽인가요?' if qty else ' 재고 금액 증가에서 수량 증가와 단가 상승의 영향을 구분할 수 있나요?'
        if answers.cause in causes:
            follow = {'생산 확대': '증산분에 대응하는 확정 주문이 있나요?', '출하 둔화': '출하 지연과 주문 취소를 구분할 수 있나요?', '수량 증가': '생산과 출하 중 어느 쪽이 더 크게 변했나요?', '단가 상승': '동일 제품의 단가 상승과 고가 제품 비중 변화를 구분할 수 있나요?'}
            return ask('I7', owner + ' · ' + answers.cause + ' (모의 답변)', follow[answers.cause], context + '증가 요인에 대한 추가 검증이 필요합니다.')
        return ask('I6', hypothesis, owner + prompt, context + '금액 증가를 수량 증가로 단정하지 않습니다.', {'cause': causes})
    causes = ['출하 증가', '감산'] if qty else ['수량 감소', '평가 변동']
    if answers.cause in causes:
        follow = {'출하 증가': '최종 판매도 함께 늘었나요?', '감산': '가동률 회복 일정이 공개됐나요?', '수량 감소': '출하 증가와 감산 중 어느 쪽의 영향이 컸나요?', '평가 변동': '평가손실충당금 변동 중 환입 효과는 얼마인가요?'}
        if owner == '고객사' and answers.cause == '감산':
            follow['감산'] = '어느 회사의 감산을 뜻하나요? 같은 기간 가동률·생산량과 고객사 입고량을 비교할 수 있나요?'
        return ask('I4', owner + ' · ' + answers.cause + ' (모의 답변)', follow[answers.cause], context + '답변의 원인을 추가로 검증해야 합니다.')
    if qty and owner == '고객사':
        return ask('I2', hypothesis, '고객사 재고 수량이 줄었다면 고객사 출하 증가와 공급사 감산에 따른 입고 감소를 구분할 수 있나요?', context + '고객사 입고와 판매를 같은 기간과 제품 기준으로 확인해야 합니다.', {'cause': causes})
    return ask('I2' if qty else 'I3', hypothesis, ('감소를 뜻하신다면, ' if q.get('inventory_trend') == '정상화' else '') + owner + (' 재고 수량 감소가 출하 증가 때문인가요, 감산 때문인가요?' if qty else ' 재고 금액 감소에서 수량 감소와 단가·평가 변동의 영향을 나눠 주시겠어요?'), context + ('생산 축소로도 수량은 줄 수 있습니다.' if qty else '평가액 변화만으로도 금액이 줄 수 있어 수요 회복을 단정할 수 없습니다.'), {'cause': causes})

OPTIONS = {'demand': ['재고 보충', '최종 판매 증가', '선구매'], 'commitment': ['수요 전망', '예약', '확정 주문'], 'shipment': ['출하 계획', '출하 실적'], 'stage': ['생산 개시', '고객 인증', '첫 출하'], 'delay': ['장비 반입', '양산 일정', '영향 미확인'], 'driver': ['판매단가', '출하량', '제품 구성']}

LABELS = {'demand': '주문 증가 원인', 'commitment': '물량 확보 단계', 'stage': '진행 단계', 'shipment': '출하량의 성격', 'delay': '영향 단계', 'driver': '매출 변화 요인'}

TOPICS = {'주문': ('demand', '최종 수요와 재고 축적 구분', '늘어난 주문은 재고 보충, 최종 판매 증가, 선구매 중 어느 쪽에 가깝나요?', '일시적인 주문은 다음 분기에 반복되지 않을 수 있습니다.', ['재고 보충 이후에도 반복 발주가 이어지고 있나요?', '최종 판매와 실제 출하 추이가 같은 방향인가요?', '선구매로 다음 분기 예정 물량이 앞당겨졌나요?']), '수주': ('commitment', '수요 전망과 주문 확정 구분', '확보한 물량은 고객 수요 전망, 예약, 확정 주문 중 어느 단계인가요?', '확보 물량의 구속력에 따라 출하 가정을 다르게 검토합니다.', ['확정 발주로 전환되는 시점은 언제인가요?', '예약의 취소나 물량 조정이 가능한가요?', '확정 주문이라도 고객 요청에 따라 납기를 이연할 수 있나요?']), '출하': ('stage', '생산과 출하 시차 확인', '안내하신 일정은 생산 개시, 고객 인증, 첫 출하 중 어느 단계인가요?', '생산을 시작해도 당기에 출하되거나 매출로 인식된다고 볼 수 없습니다.', ['고객 인증 완료 전 생산분의 출하 일정은 언제인가요?', '고객 인증 후 상업 출하까지 얼마나 걸리나요?', '첫 출하분의 매출 인식 조건은 무엇인가요?']), '장비': ('delay', '장비 납기와 양산 일정 구분', '공개 가능한 범위에서 장비 반입과 양산 중 어느 단계에 영향이 있나요?', '납기 변화가 바로 양산 지연을 의미하지 않습니다.', ['반입 시점의 변화는 설치 일정 내에 흡수할 수 있나요?', '양산 일정 변화가 첫 출하에도 영향을 주나요?', '어떤 공개 일정으로 영향을 다시 확인할 수 있을까요?']), '매출': ('driver', '가격과 물량 분리', '공개 가능한 매출 변화의 주된 요인은 무엇인가요?', '같은 매출 변화도 서로 다른 제품 가정에서 발생할 수 있습니다.', ['동일 사양 기준으로도 단가가 달라졌나요?', '출하량 변화가 최종 판매 흐름과 일치하나요?', '제품별 단가를 고정해도 고가품 비중 효과가 남나요?'])}

def history(q, day, facts, announcement, *, direct=None):
    items = []
    if q['ambiguous'] or q['unsupported'] or q.get('product_detail'):
        return items
    if q['metric'] == '출하' and (q['end'] is None or q.get('stage_only') or q.get('shipment_basis') == '출하 실적'):
        return items
    items.extend(ir_history.related(q, day))
    if q['metric'] == '출하' and q['scope'] == '연결' and (q['end'] == '2024-09-30') and (q['product'] in ('DRAM', 'NAND')):
        key = q['product'] + ' 출하'
        for report in reports.visible(day):
            entry = report['values'][key]
            items.append(dict(source=report['broker'], kind=report['kind'], published=report['published'], detail=f"3Q24E {key} {entry['value']}% QoQ · {entry['page']}쪽 " + report['warning'], url=report['url'] + '#page=' + str(entry['page'])))
    if q['metric'] == '장비' and 'equipment_window' in q:
        first, last = q['equipment_window']
        contract = relations.visible(day).get('hanmi')
        if contract and (not first or (first <= contract['end'] and contract['start'] <= last)):
            items.append(dict(source=contract['issuer'], published=contract['published'], kind='원공시 · 발언과 동일 건인지 미확인', url=contract['url'], detail=' / '.join(contract['excerpt'])))
    if q['metric'] in ('매출', '영업이익') and q['scope'] == '연결' and (q['end'] == '2024-09-30') and (q['preferred'] == '3개월'):
        for r in reports.visible(day):
            field = r['values'][q['metric']]
            items.append(dict(source=r['broker'], published=r['published'], kind=r['kind'], detail=f"{q['metric']} {field['raw']} {field['unit']} · 3Q24E · {field['page']}쪽", url=r['url'] + '#page=' + str(field['page'])))
    amount = None
    if announcement:
        items.append(dict(source=announcement['issuer'], published=announcement['published'], kind=announcement['kind'], detail=announcement['excerpt'], url=announcement['url']))
        amount = items[-1]
    for index, f in enumerate(facts):
        items.append(dict(source=f['issuer'], published=f['published'], kind=f['kind'], detail=f"{f['end']} · {f['row_name']} / {f['col_name']} / {f['raw']} {f['unit']}", url=f['url']))
        if index == 0:
            amount = items[-1]
    items.sort(key=lambda it: it['published'], reverse=True)
    if direct is not None and amount is not None:
        direct.extend((i for i, item in enumerate(items) if item is amount))
    return items

def candidate(rule, title, question, reason, points, evidence=False, excluded=''):
    return dict(rule=rule, hypothesis=title, question=question, reason=reason, points=points, score=sum(points), evidence=evidence, excluded=excluded, choices={})

def rank(candidates):
    usable = [item for item in candidates if not item['excluded']]
    return sorted(usable, key=lambda it: (-it['score'], -int(it['evidence']), it['rule']))[0]

def select(q, answers, primary, items, confirmed, *, direct=()):
    topic = q['metric']
    candidates = []
    controls = {}
    if primary:
        priority = primary['rule'] in ('I1', 'P1', 'U1', 'S0')
        first = candidate(primary['rule'], primary['hypothesis'], primary['question'], primary['reason'], [2, 2, 2] if priority else [2, 2, 1], bool(confirmed))
        first['choices'] = primary['choices']
        candidates.append(first)
    forecasts = []
    if confirmed and q.get('compare_forecast') and primary and (primary['rule'] in ('S1', 'C3')) and (len(direct) == 1) and (items[direct[0]]['source'] == 'SK하이닉스'):
        estimates = [i for i, r in enumerate(items) if r['kind'] == '증권사 추정']
        for broker in ('교보증권', 'DS투자증권'):
            forecasts.extend((i for i in estimates if items[i]['source'] == broker and items[i]['published'] < '2024-10-24' and items[i]['detail'].startswith(topic + ' ') and (' 십억원 · 3Q24E · ' in items[i]['detail'])))
        if len(estimates) != 2 or [items[i]['source'] for i in forecasts] != ['교보증권', 'DS투자증권']:
            forecasts = []
        if forecasts and (not (topic == '매출' and answers.driver in OPTIONS['driver'])):
            sales = topic == '매출'
            candidates.append(candidate('GAP_S' if sales else 'GAP_P', '매출 전망의 가격·물량 가정 검증' if sales else '영업이익 전망의 원가·비용 가정 검증', '3분기 연결 매출을 제품별로 보면 판매단가와 출하량, 제품 구성의 영향을 각각 어떻게 구분할 수 있나요?' if sales else '3분기 연결 영업이익에서 제조원가율 변화와 일회성 비용·환입의 영향을 나눠 설명해 주시겠어요?', '교보증권과 DS투자증권의 발표 전 추정치를 각각 비교합니다. ' + ('판매단가와 출하량이 함께 바뀌면 매출 합계만으로 각 효과를 분리하기 어렵습니다.' if sales else '원가 변화와 일회성 항목은 다음 분기 이익에 미치는 영향이 다를 수 있습니다.') + (' 회사 발표 금액은 억 원 단위로 반올림됐습니다.' if items[direct[0]]['kind'] == '회사 실적 발표' else ''), [2, 2, 2], True))
    if primary and primary['rule'] == 'Q1':
        stated = q.get('shipment_basis')
        if not stated:
            controls['shipment'] = OPTIONS['shipment']
        value = stated or answers.shipment
        if value in OPTIONS['shipment']:
            origin = '입력 발언' if stated else '모의 답변'
            candidates[0]['excluded'] = origin + '으로 구분 · ' + value
            plan = value == '출하 계획'
            candidates.append(candidate('Q2' if plan else 'Q3', value + ' · ' + origin, '계획의 비교 기준은 직전 분기 실적인가요, 기존 계획인가요?' if plan else '실제 출하 변화가 고객의 최종 판매 흐름과 일치하나요?', '비교 기준이 다르면 같은 계획도 증감 방향이 달라질 수 있습니다.' if plan else '고객의 재고 조정도 출하에 영향을 줍니다. ' + origin + '은 공개 실적 근거가 아닙니다.', [2, 2, 1]))
    if topic in TOPICS and (not primary or primary['rule'] == 'S1'):
        key, hypothesis, prompt, reason, follow = TOPICS[topic]
        options = OPTIONS[key]
        value = getattr(answers, key)
        controls[key] = options
        if not primary:
            question = candidate(key + '-1', hypothesis, prompt, reason, [2, 2, 2], bool(items))
            question['choices'] = {key: options}
            candidates.append(question)
        if value:
            candidates[0]['excluded'] = '모의 답변으로 확인 · ' + value
            candidates.append(candidate(key + '-2', hypothesis, follow[options.index(value)], f'모의 답변 ‘{value}’의 후속 검증입니다. ' + reason, [2, 2, 1], bool(items)))
        candidates.append(candidate(key + '-3', hypothesis, '비교 기준은 전년 동기와 직전 분기 중 어느 쪽인가요?', '비교 시점이 달라지면 증감 해석도 달라집니다.', [1, 1, 2]))
    balance = topic == '재고' and (not q.get('inventory_trend')) and q.get('end') and (q.get('owner') == '자사') and (q.get('unit') == '금액')
    if confirmed and (balance or topic in ('매출', '매출원가', '판관비', '영업이익')):
        candidates.append(candidate('published', topic, '공개 금액은 얼마인가요?', '기준 기간의 금액 확인', [2, 1, 2], True, '이미 공개된 수치 · 출처 이력 참조'))
    if topic == '재고' and (not q['unsupported']):
        for key, title in (('owner', '재고 대상'), ('unit', '금액 또는 수량')):
            resolved = getattr(answers, key) or q[key]
            if resolved:
                candidates.append(candidate('known-' + key, title, title + ' 확인', title, [1, 2, 2], False, '발언 또는 모의 답변에서 확인 · ' + resolved))
        if primary['rule'] not in ('I1', 'I8', 'U1'):
            candidates.append(candidate('I5', '비교 시점 확인', '비교한 재고 기준일은 언제인가요?', '기준일이 다른 잔액은 직접 비교하기 어렵습니다.', [1, 1, 2]))
    for c in candidates:
        rule = c['rule']
        if c['evidence'] and confirmed:
            if rule in ('GAP_S', 'GAP_P'):
                basis = '증권사별 전망과 공개 실적 · 차이 원인 미확인'
            elif rule == 'published':
                basis = '공개 금액'
            elif rule in ('I4', 'I7', 'driver-2'):
                basis = '금액 근거 있음 · 원인은 모의 답변'
            elif topic == '재고':
                basis = '자사 잔액 근거 · 증감 원인 미확인'
            else:
                basis = '금액 근거 있음 · 원인 미확인'
        elif c['evidence']:
            basis = '관련 자료 · 직접 근거 미확인'
        elif rule == 'F1' and items:
            basis = '추정 자료 · 실적 근거 아님'
        elif rule in ('I4', 'I7'):
            basis = '직접 근거 없음 · 원인은 모의 답변'
        elif rule.startswith('known-'):
            basis = '입력 발언 또는 모의 답변'
        else:
            basis = '직접 근거 없음'
        c['basis'] = basis
    selected = rank(candidates).copy()
    selected['controls'] = controls
    positions = list(direct) if confirmed else []
    selected['grounding'] = dict(category='amount' if positions else 'related' if items else 'none', direct=positions, related=[i for i in range(len(items)) if i not in positions])
    if forecasts:
        selected['grounding']['forecasts'] = forecasts
        selected['grounding']['related'] = [i for i in selected['grounding']['related'] if i not in forecasts]
    selected['audit'] = [{k: c[k] for k in ('rule', 'hypothesis', 'score', 'points', 'evidence', 'basis', 'excluded')} for c in candidates]
    return selected

interview = NS(history=history,select=select)

review = NS(held_brokers=lambda day: {})

def quarter_reference(row, field):
    """One-based DART coordinates. Source period describes the original table."""
    q = row['q']
    end = q[:4] + '.' + ('03.31', '06.30', '09.30', '12.31')[int(q[-1]) - 1]
    cell = row['cells'][field]
    if type(cell['section']) is not int or not 0 <= cell['section'] < len(row['sections']):
        raise ValueError('원문 섹션 불일치')
    source = row['sections'][cell['section']]
    key = field.removesuffix('_ytd')
    names = {'sales': ('매출액', '영업수익'), 'profit': ('영업이익', '영업이익(손실)'), 'sga': ('판매비와관리비',), 'cost': ('매출원가',), 'inventory': ('재고자산',)}
    span = '기말' if key == 'inventory' else '누적' if field.endswith('_ytd') else '3개월'
    receipt = row['receipt']
    if row['scope'] != '연결' or row['unit'] != '백만원' or row['reconciliation'] != 0 or (not re.fullmatch('[0-9]{14}', receipt)) or (receipt[:8] != row['published'].replace('-', '')) or (row['main'] != 'https://dart.fss.or.kr/dsaf001/main.do?rcpNo=' + receipt) or (not source['url'].startswith('https://dart.fss.or.kr/report/viewer.do?rcpNo=' + receipt + '&dcmNo=')) or (not re.fullmatch('[0-9a-f]{64}', source['sha256'])) or ('연결' not in source['section']) or (not source['collected']) or any((type(cell[k]) is not int or cell[k] < 1 for k in ('table', 'row', 'col'))) or (cell['label'].partition(' ')[0] not in names[key]) or (cell['span'] != span) or (end not in cell['period']) or (key != 'inventory' and q[:4] + '.01.01' not in cell['period']):
        raise ValueError('분기 원문 연결 검수 필요')
    value = cell['value']
    if type(value) is not int or cell['raw'] != (f'({-value:,})' if value < 0 else f'{value:,}'):
        raise ValueError('원문 금액 불일치')
    return dict(q=q, receipt=receipt, published=row['published'], main=row['main'], section=dict(source), cell=dict(cell))

def quarter_evidence(rows, day, quarter, metric, period):
    """Missing public data yields no claim. Inconsistent evidence raises ValueError."""
    fields = {'매출': 'sales', '영업이익': 'profit', '매출원가': 'cost', '판관비': 'sga', '재고': 'inventory'}
    key = fields.get(metric)
    if not key or not re.fullmatch('20[0-9]{2}Q[1-4]', quarter) or period not in (('기말',) if key == 'inventory' else ('3개월', '누적')):
        return None
    visible = {}
    for row in rows:
        if date.fromisoformat(row['published']) <= day:
            if row['q'] in visible:
                raise ValueError('분기 판본 중복')
            visible[row['q']] = row
    current = visible.get(quarter)
    if not current:
        return None
    n = int(quarter[-1])
    derived = n == 4 and period == '3개월'
    field = key + '_ytd' if derived or period == '누적' else key
    refs = [quarter_reference(current, field)]
    value = refs[0]['cell']['value']
    gap_check = None
    if period == '3개월' and (derived or current[key + '_gap']):
        prior = visible.get(quarter[:5] + str(n - 1))
        if not prior:
            return None
        if prior['published'] >= current['published'] or (derived and current['prior_receipt'] != prior['receipt']):
            raise ValueError('차감 대상 공시 불일치')
        before = quarter_reference(prior, key + '_ytd')
        total = quarter_reference(current, key + '_ytd')
        difference = total['cell']['value'] - before['cell']['value']
        if derived:
            refs.append(before)
            value = difference
        else:
            gap_check = dict(value=difference, gap=value - difference, sources=[total, before])
        if value - difference != current[key + '_gap']:
            raise ValueError('누적 차감 검수 필요')
    if period != '누적' and current[key] != value:
        raise ValueError('분기 금액 불일치')
    return dict(issuer='SK하이닉스', scope='연결', unit='백만원', metric=metric, q=quarter, period=period, value=value, method='annual_less_q3_ytd' if derived else 'reported', published=current['published'], sources=refs, gap_check=gap_check)

def quarter_request(q, text, day, *, allow_indexed=False):
    """Restrict the extra index to one explicit consolidated actuals request."""
    metric = q['metric']
    if metric not in ('매출', '매출원가', '판관비', '영업이익', '재고') or q['scope'] != '연결' or any((q.get(k) for k in ('unsupported', 'conflict', 'ambiguous', 'forecast_only', 'product', 'product_detail', 'inventory_unmatched'))) or (q['owner'] == '고객사') or (q['unit'] == '수량'):
        return None
    text = financial_phrasing(text)
    s = re.sub('(?<!\\d)000660(?!\\d)', ' ', text.lower())
    s = re.sub('(?<![a-z0-9])q([1-4])\\s+(?:fy\\s*)?((?:20)?\\d\\d)(?!\\d|개월|월|일|%|억|원)', '\\2q\\1', s)
    s = re.sub('([1-4])\\s*분기\\s*((?:20)?\\d\\d)년', '\\2년\\1분기', s)
    s = re.sub('\\s+', '', s)
    if metric == '재고':
        s = re.sub('((?:20)?\\d\\d)년말', '\\1q4', s)
    match = re.search('(?:(?:fy)?((?:20)?\\d\\d)년?|올해|금년|재작년|작년|지난해)?(?:q([1-4])|([1-4])분기|([1-4])q((?:20)?\\d\\d)?)|(?:이번|직전|지난)분기', s)
    if not match:
        return None
    prefix, a, b, c, suffix = match.groups()
    if prefix and suffix:
        return None
    year = day.year
    if a or b or c:
        n = int(a or b or c)
        if prefix or suffix:
            year = 2000 + int((prefix or suffix)[-2:])
        elif match[0].startswith('재작년'):
            year -= 2
        elif match[0].startswith(('작년', '지난해')):
            year -= 1
    else:
        n = (day.month - 1) // 3 + 1 - int(not match[0].startswith('이번'))
        if n == 0:
            year, n = (year - 1, 4)
    quarter = f'{year}Q{n}'
    end = f'{year}-' + ('03-31', '06-30', '09-30', '12-31')[n - 1]
    if q['end'] != end or (not allow_indexed and quarter in ('2024Q2', '2024Q3')):
        return None
    tail = s[match.end():]
    if metric == '재고' and match[0].endswith('분기') and tail.startswith('말'):
        tail = tail[1:]
    rest = s[:match.start()] + ' ' + tail
    rest = re.sub('(?:이|가)?얼마(?:였나요|인가요|였습니까|입니까|야)?[?？.]*$|확인(?:해주세요|부탁드립니다|부탁합니다)[?？.]*$', '', rest)
    rest = re.sub('sk하이닉스|하이닉스|skhynix|연결|전사|실제|확정|실적|발표액|공시|기준|조회|알려주세요|보여주세요|얼마(?:였나요|인가요|야)?|금액|[은는의을를 ?？.,]', '', rest)
    if metric == '재고':
        if q['preferred'] == '누적' or '3개월' in rest or '당분기' in rest:
            return None
        rest = re.sub('자사|당사|우리회사|장부가|장부|기말|말일', '', rest)
        if rest not in ('재고', '재고자산', '인벤토리', 'inventory'):
            return None
        return (quarter, metric, '기말')
    rest = re.sub('누적|누계|3개월|당분기', '', rest)
    labels = {'매출': ('매출', '매출액', '외형', 'revenue', 'sales'), '매출원가': ('매출원가', 'cogs'), '판관비': ('판관비', '판매비와관리비'), '영업이익': ('영업이익', '영업손익', 'operatingprofit')}
    if rest in labels[metric]:
        return (quarter, metric, q['preferred'])
    return None

def quarter_history(result):
    """Keep operand dates distinct from the date a difference became knowable."""
    records = []
    derived = result['method'] == 'annual_less_q3_ytd'
    gap = result['gap_check']
    sources = result['sources']
    entries = [('연간' if derived else '공시', sources[0])]
    if derived:
        entries.append(('차감', sources[1]))
    if gap:
        entries.extend(zip(('대조 누적', '대조 차감'), gap['sources']))
    for pos, (role, ref) in enumerate(entries):
        cell = ref['cell']
        detail = f"{ref['q']} · {result['metric']} {cell['span']} {cell['raw']} 백만원 · 표 {cell['table']} 행 {cell['row']} 열 {cell['col']}"
        if pos == 0 and derived:
            detail += f" · 연간 − 3분기 누적 = 4분기 {result['value']:,} 백만원"
        if pos == 0 and gap:
            detail += f" · 공시 3개월 − 누적 차감값 = {gap['gap']:+,} 백만원"
        records.append(dict(source=result['issuer'], kind='DART 연결 · ' + role, published=ref['published'], detail=detail, url=ref['section']['url']))
    return records

def cash_request(text, scope):
    text = amount_wording(quarter_phrasing(text))
    s = re.sub('(?<!\\d)000660(?!\\d)', 'sk하이닉스', text.lower())
    s = re.sub('\\s+', '', s).rstrip('?？.')
    if not re.search('유형자산|capex|설비투자|(?:장비|asml|계약).*(?:지급|결제)', s):
        return None
    empty = dict(state='clarify', q=None, period=None)
    if scope != '연결' or '별도' in s:
        return empty
    if re.search('계약|장비|asml|발주|특정|공급사|거래처|업체별|개별|선급금', s):
        return dict(empty, state='contract')
    match = re.search('(?<!\\d)((?:20)?\\d\\d)년?(?:q([1-4])|([1-4])분기)', s)
    if not match:
        return empty
    q = '20' + match[1][-2:] + 'Q' + (match[2] or match[3])
    rest = s[:match.start()] + ' ' + s[match.end():]
    rest = re.sub('(?:sk하이닉스|skhynix|하이닉스)(?:의)?', '', rest, count=1)
    rest = re.sub('(?:연결|전사|실제|공시)(?:기준)?', '', rest.replace(' ', ''))
    rest = re.sub('(?:은|는|이|가|을|를)?(?:얼마(?:였나요|인가요|입니까|야)?|알려주세요|확인해주세요|조회|보여주세요)$', '', rest)
    periods = re.findall('3개월|당분기|누적|누계', rest)
    if len(periods) > 1:
        return empty
    period = '누적' if periods and periods[0] in ('누적', '누계') else '3개월'
    rest = re.sub('3개월|당분기|누적|누계', '', rest)
    reported = '유형자산(?:의)?취득(?:에따른|관련)?(?:(?:현금)?(?:지급액|지출액|지급금액|지급)|현금유출액?)'
    purchase = '유형자산(?:(?:의)?취득(?:으로|에)|을?(?:사는|취득하는|매입하는)데)'
    spent = '(?:지급한|지출한|쓴)현금(?:은|이)?(?:얼마(?:였죠|죠|였어요)|궁금합니다)?'
    question = '현금(?:을|으로)?얼마(?:나)?(?:썼|지급했|지출했)(?:나요|습니까|죠|어요)'
    if not (re.fullmatch(reported, rest) or re.fullmatch(purchase + '(?:' + spent + '|' + question + ')', rest)):
        return empty
    return dict(state='request', q=q, period=period)

def cash_result(request, day, purchases, interim):
    """Use only original current and prior YTD outflows, in KRW millions."""
    if request['state'] != 'request':
        return dict(request, sources=[])
    q, period = (request['q'], request['period'])
    if not re.fullmatch('20\\d\\dQ[1-4]', q) or period not in ('3개월', '누적'):
        raise ValueError('지급 기간 확인 필요')
    visible = {}
    for row in purchases + interim:
        if date.fromisoformat(row['published']) > day or row['q'][:4] != q[:4]:
            continue
        if row['q'] in visible:
            raise ValueError('지급 판본 중복')
        visible[row['q']] = row
    if q not in visible:
        return dict(request, state='missing', sources=[])
    targets = [q]
    if period == '3개월' and (not q.endswith('1')):
        targets.append(q[:-1] + str(int(q[-1]) - 1))
    refs = []
    for key in targets:
        if key not in visible:
            raise ValueError('직전 누적 공시 누락')
        row = visible[key]
        if 'cells' in row:
            c = row['cells']['outflow']
            source = row['sections'][c['section']]
            link = c['link']
        else:
            c, source, link = (row['cell'], row['source'], row['link'])
        receipt = row['receipt']
        end = key[:4] + '.' + ('03.31', '06.30', '09.30', '12.31')[int(key[-1]) - 1]
        if c['unit'] != '백만원' or c['label'] != '유형자산의 취득' or any((type(c[k]) is not int or c[k] < 1 for k in ('table', 'row', 'col'))) or (c['col'] != 2) or (end not in c['period']) or (key[:4] + '.01.01' not in c['period']) or (type(c['value']) is not int) or (c['value'] >= 0) or (c['raw'] != f"({-c['value']:,})") or (not re.fullmatch('[0-9]{14}', receipt)) or (receipt[:8] != row['published'].replace('-', '')) or (not source['url'].startswith('https://dart.fss.or.kr/report/viewer.do?rcpNo=' + receipt + '&')) or (not re.fullmatch('[0-9a-f]{64}', source['sha256'])) or (link != source['url'] + '#:~:text=' + quote(c['raw'], safe='')) or (refs and row['published'] >= refs[0]['published']):
            raise ValueError('유형자산 지급 원문 검수 필요')
        refs.append(dict(q=key, published=row['published'], receipt=receipt, cell=c, section=source, link=link))
    paid = -refs[0]['cell']['value'] + (refs[1]['cell']['value'] if len(refs) == 2 else 0)
    if paid < 0:
        raise ValueError('누적 지급 감소 검토 필요')
    return dict(request, state='verified', sources=refs, paid=paid, unit='백만원', issuer='SK하이닉스', scope='연결', published=refs[0]['published'], basis='published', method='ytd_difference' if len(refs) == 2 else 'reported')

def cash_question(result):
    state = result['state']
    if state == 'verified':
        return dict(rule='CF1', hypothesis='지급 시점과 생산능력 증가 시점의 차이', question='이번 지급액 중 기존 설비 유지와 신규 증설의 비중은 각각 얼마이고, 증설분은 언제 양산에 투입되나요?', reason='연결 현금흐름표는 유형자산 취득 지급액을 보여 줍니다. 계약별 배분과 실제 가동 시점은 추가 확인이 필요합니다.', choices={})
    if state == 'contract':
        return dict(rule='CF2', hypothesis='개별 계약 지급액 확인 필요', question='해당 계약의 지급 일정과 실제 지급액을 확인할 수 있는 계약별 자료가 있나요?', reason='전사 유형자산 취득 현금 유출을 특정 계약에 배분할 근거가 없습니다.', choices={})
    if state == 'error':
        return dict(rule='CF4', hypothesis='원문 재검수 필요', question='해당 분기와 직전 누적 공시의 판본을 다시 확인할까요?', reason='지급액 근거를 검증하지 못해 금액을 표시하지 않습니다.', choices={})
    if state == 'missing':
        return dict(rule='CF3', hypothesis='기준일에 확인 가능한 지급 근거 부족', question='공시된 다른 분기와 비교할까요, 해당 분기 현금흐름표를 기다릴까요?', reason='해당 기준일까지 확인한 분기 지급 근거가 없어 금액을 표시하지 않습니다.', choices={})
    return dict(rule='CF0', hypothesis='투자 금액의 기준 확인', question='투자 계획, 계약액, 회계상 취득액, 현금 지급액 중 어느 기준인가요?', reason='SK하이닉스 연결 유형자산 취득 지급액은 연도와 분기를 지정해 당분기 또는 누적으로 조회합니다.', choices={})

def payment_answer(req, q, request):
    error = None
    try:
        previous = recent = []
        if request['state'] == 'request':
            if request['q'].startswith('2026'):
                recent = interim_view.view(req.day, 'published')['rows']
            else:
                previous = cash_purchases.reviewed()
        result = cash_result(request, req.day, previous, recent)
    except (OSError, ValueError, KeyError, IndexError, TypeError):
        error = '유형자산 지급 원문 검수 필요'
        result = dict(request, state='error', sources=[])
    verified = result['state'] == 'verified'
    q.update(metric='유형자산 취득 지급액' if request['q'] else '투자 금액 확인', label=request['q'] + ' ' + request['period'] if request['q'] else '기준 미확인', preferred=request['period'] or '')
    items = []
    for ref in result['sources']:
        cell = ref['cell']
        items.append(dict(source=result['issuer'], published=ref['published'], kind='DART 연결 · 유형자산 취득', detail=f"{ref['q']} 누적 유출 · 표 {cell['table']} 행 {cell['row']} 열 {cell['col']}", url=ref['link']))
    primary = cash_question(result)
    chosen = interview.select(q, req.answers, primary, items, verified, direct=range(len(items)))
    return dict(intent=q, facts=[], announcement=None, suggestion=chosen, history=items, quarter_evidence=None, quarter_error=error, inventory_comparison=None, payment_evidence=result)

def preliminary_answer(req, q):
    """Restrict explicit 2026 provisional requests to one reviewed three-month cell."""
    compact = re.sub('\\s+', '', req.text.lower())
    text = re.sub('잠정\\s*(?:치|실적(?:\\s*중)?)?', ' ', amount_wording(req.text))
    text = re.sub('공정\\s*공시', '공시', text)
    text = re.sub('(?:이|가)?\\s*(?:얼마였죠|나왔나요|알려줘|알려\\s*주시겠어요)\\s*[?？.]*\\s*$', '', text)
    if q.get('issuer_conflict'):
        prompt = recommend(q, req.answers, False)
        return dict(intent=q, facts=[], announcement=None, history=[], quarter_evidence=None, quarter_error=None, inventory_comparison=None, preliminary_evidence=dict(state='unreviewed', source=None), suggestion=interview.select(q, req.answers, prompt, [], False))
    args = quarter_request(q, text, req.day)
    state = 'unreviewed'
    ref = None
    error = None
    if q['ambiguous'] or compact.count('잠정') != 1 or re.search('비교|확정|정기보고서|차이|말고|아닌|제외|아니라', compact) or ('연결' in compact and '별도' in compact) or ('매출' in compact and '영업이익' in compact) or (not re.search('[1-4]분기|q[1-4]|[1-4]q|(?:이번|직전|지난)분기', compact)):
        state = 'ambiguous'
    elif args and args[0] in ('2026Q1', '2026Q2', '2026Q3') and (args[1] in ('매출', '영업이익')) and (args[2] == '3개월') and (not re.search('누적|누계', compact)):
        try:
            releases = preliminary.reviewed()
            if [r['q'] for r in releases] != ['2026Q1', '2026Q2', '2026Q3']:
                raise ValueError
            snapshot = preliminary_result(req.day, 'published', releases, interim_result(req.day, 'published', []))
            row = next((r for r in snapshot['rows'] if r['q'] == args[0]), None)
            if row:
                key = 'sales' if args[1] == '매출' else 'profit'
                ref = {k: row[k] for k in ('issuer', 'q', 'published', 'ready', 'receipt', 'version', 'sha256', 'unit', 'scope')}
                ref.update(cell=row['cells'][key], basis='published')
                state = 'verified'
            else:
                state = 'before'
        except (ValueError, KeyError, TypeError, IndexError, OSError, AttributeError):
            state = 'error'
            error = '잠정 공시 원문 재검수 필요'
    prompts = {'ambiguous': ('분기와 지표 확인', '어느 분기의 잠정 매출 또는 영업이익을 확인할까요?', '분기와 지표를 하나씩 지정하고 정기보고서와 잠정 공시를 구분해 주세요.'), 'unreviewed': ('검수 범위 확인', 'SK하이닉스의 연결 기준 당분기 매출 또는 영업이익인가요?', '검수한 잠정 실적 범위 밖입니다. 다른 공시 금액으로 대체하지 않습니다.'), 'before': ('공개 전 잠정 실적', '기준일을 바꾸거나 이전 분기의 실적을 확인할까요?', '조회 기준일 말까지 해당 분기의 잠정 공시가 공개되지 않았습니다.'), 'error': ('원문 판본 확인', '공시 원문 판본을 다시 확인할까요?', error), 'verified': ('잠정치의 변동 가능성', '잠정 실적에 반영한 추정 항목 중 결산 과정에서 조정될 수 있는 부분은 무엇인가요?', '연결 잠정 실적입니다. 정기보고서의 금액과 다를 수 있습니다.')}
    hypothesis, question, reason = prompts[state]
    primary = dict(rule='PRE_' + state.upper(), hypothesis=hypothesis, question=question, reason=reason, choices={})
    items = []
    if ref:
        cell = ref['cell']
        items.append(dict(source=ref['issuer'], published=ref['published'], kind='DART 연결 잠정 실적', detail=f"{ref['q']} {cell['label']} · 표 {cell['table']} 행 {cell['row']} 열 {cell['col']}", url=cell['link']))
    return dict(intent=q, facts=[], announcement=None, history=items, quarter_evidence=None, quarter_error=error, inventory_comparison=None, preliminary_evidence=dict(state=state, source=ref), suggestion=interview.select(q, req.answers, primary, items, bool(ref), direct=range(len(items))))

def query(req):
    text, loss = loss_wording(req.text)
    q = interpret(text, req.day, req.scope)
    if loss and (q['metric'] != '영업이익' or q['scope'] != '연결' or q['forecast_only'] or ('잠정' in text)):
        q.update(unsupported=True)
    if not loss and '잠정' in req.text and ((q.get('end') or '').startswith('2026') or '2026' in req.text):
        return preliminary_answer(req, q)
    payment = cash_request(req.text, req.scope)
    if payment and (not q['unsupported']) and (q['metric'] == '미등록'):
        return payment_answer(req, q, payment)
    facts = []
    if q['metric'] == '재고':
        mismatch = any((q[key] and getattr(req.answers, key) and (q[key] != getattr(req.answers, key)) for key in ('owner', 'unit')))
        if mismatch and (not q['unsupported']):
            q.update(unsupported=True, conflict='입력 발언과 선택한 재고 대상 또는 단위가 다릅니다. 어느 기준으로 확인할까요?', clarification_reason='자사 재고 장부금액과 고객사 재고 또는 물량을 혼용하지 않습니다.')
        q['owner'] = q['owner'] or req.answers.owner
        q['unit'] = q['unit'] or req.answers.unit
        q['inventory_unmatched'] = mismatch or q['owner'] == '고객사' or q['unit'] == '수량'
    error = None
    try:
        facts = [] if loss else [connect(fact) for fact in search(db, q, req.day)]
    except (ValueError, OSError, IndexError, KeyError, TypeError):
        error = '공시 원문 검수 필요'
    if q.get('compare_forecast'):
        facts = [f for f in facts if f['period'] == '3개월']
    facts.sort(key=lambda f: f['period'] != q['preferred'])
    announcement = None if error or loss else release.lookup(q, req.day)
    extra = comparison = None
    args = None if error or facts or announcement else quarter_request(q, text, req.day, allow_indexed=loss)
    if args:
        try:
            if args[0] in ('2026Q1', '2026Q2', '2026Q3'):
                snapshot = interim_view.view(req.day, 'published')
                extra = interim_view.ir_result(snapshot, req.day, *args)
            else:
                extra = quarter_evidence(quarter_costs.history(req.day), req.day, *args)
        except (OSError, ValueError, KeyError, IndexError, TypeError):
            error = '분기 원문 검수 필요'
    if loss and (not args or (extra and extra['value'] >= 0)):
        extra = None
        q.update(unsupported=True, conflict=q['conflict'] or '손실을 전제하지 않고 연결 영업손익을 확인할까요?', clarification_reason='정기 공시에서 해당 기간의 연결 영업손익이 음수인 경우에만 손실로 표시합니다.')
    if facts and q['metric'] == '재고' and (q['scope'] == '연결') and q['end'] and any((f['period'] == '전기말' for f in facts)):
        try:
            original = quarter_evidence(quarter_costs.history(req.day), req.day, q['end'][:4] + 'Q4', '재고', '기말')
            if not original or len(facts) != 1:
                raise ValueError('연말 공시 대조 불가')
            ref = original['sources'][0]
            note = facts[0]
            if note['end'] != original['q'][:4] + '-12-31' or note['unit'] != original['unit'] or note['published'] <= ref['published'] or (note['raw'] != ref['cell']['raw']) or (note['eok'] != f"{original['value'] // 100:,}.{original['value'] % 100:02}"):
                raise ValueError('연말 공시 대조 불일치')
            comparison = original
        except (OSError, ValueError, KeyError, IndexError, TypeError):
            error = '연말 재고와 후속 주석 대조 필요'
            facts = []
    confirmed = bool(facts or announcement or extra)
    suggestion = recommend(q, req.answers, confirmed)
    if loss and extra:
        suggestion.update(hypothesis='영업손실 원인 확인', question='영업손실 중 일회성 비용과 반복되는 원가 부담을 나눠 설명해 주시겠어요?', reason='연결 영업손익의 음수 부호를 유지했습니다. 손실 원인은 추가 확인이 필요합니다.')
    if error:
        suggestion['reason'] = error + ' · 자료 검증에 실패해 금액을 표시하지 않습니다.'
    if announcement and (not facts):
        suggestion['reason'] = '현재 회사 실적 발표의 억 원 단위 수치만 확인됩니다. 세부 효과는 추가 확인이 필요합니다.'
    direct = []
    items = [] if error or loss else interview.history(q, req.day, facts, announcement, direct=direct)
    field = q['metric']
    if field == '출하' and q['product'] in ('DRAM', 'NAND'):
        field = q['product'] + ' 출하'
    brokers = [item['source'] for item in items if item['kind'] == '증권사 추정']
    if brokers and field in ('매출', '영업이익', 'DRAM 출하', 'NAND 출하'):
        blocked = review.held_brokers(req.day).get(field, [])
        held = [broker for broker in brokers if broker in blocked]
        if held:
            q.update(forecast_held=True, held_sources=held)
            keep = [i for i, item in enumerate(items) if item['kind'] != '증권사 추정' or item['source'] not in held]
            direct = [keep.index(i) for i in direct if i in keep]
            items = [items[i] for i in keep]
    if extra:
        direct.extend(range(len(items), len(items) + len(extra['sources'])))
        items.extend(quarter_history(extra))
    if comparison:
        items.extend(quarter_history(comparison))
    chosen = interview.select(q, req.answers, suggestion, items, confirmed, direct=direct)
    return dict(intent=q, facts=facts, announcement=announcement, suggestion=chosen, history=items, quarter_evidence=extra, quarter_error=error, inventory_comparison=comparison)

def review_date(value):
    if not isinstance(value, str) or len(value) != 10 or date.fromisoformat(value).isoformat() != value:
        raise ValueError('날짜는 YYYY-MM-DD 형식으로 지정하세요.')
    return date.fromisoformat(value)

def calculate(ds, actuals, req):

    def value(label):
        return D(ds['values'][label]['value'])

    def previous(label):
        return D(actuals[label]['raw'].replace(',', '')) / 1000

    def run(shocks):
        values = {}
        factors = {}
        for name in ('DRAM', 'NAND'):
            price = value(name + ' ASP') + getattr(shocks, name.lower() + '_p')
            volume = value(name + ' 출하') + getattr(shocks, name.lower() + '_q')
            if min(price, volume) < -100:
                raise ValueError('가격과 물량의 감소율은 100%를 초과할 수 없습니다.')
            factors[name] = dict(p=price, q=volume, prior=value(name + ' 전기매출'))
            values[name] = factors[name]['prior'] * (1 + price / 100) * (1 + volume / 100)
        values['기타'] = value('기타 매출')
        sales = sum(values.values())
        rate = previous('매출원가') / previous('매출') + shocks.cost_pp / 100
        sga = previous('판관비') + shocks.sga_delta
        if rate < 0 or sga < 0:
            raise ValueError('매출원가율과 판관비는 음수로 설정할 수 없습니다.')
        values.update({'매출': sales, '매출원가': sales * rate, '판관비': sga, '영업이익': sales - sales * rate - sga})
        return dict(values=values, factors=factors, rate=rate * 100)
    base = run(Scenario(day=req.day))
    changed = run(req)
    delta = {k: v - base['values'][k] for k, v in changed['values'].items()}
    bridge = []
    for key in ('dram_p', 'dram_q', 'nand_p', 'nand_q', 'cost_pp', 'sga_delta'):
        shift = getattr(req, key)
        single = run(Scenario(day=req.day, **{key: shift}))['values']
        bridge.append(dict(key=key, shift=shift, sales=single['매출'] - base['values']['매출'], profit=single['영업이익'] - base['values']['영업이익']))
    for product in ('DRAM', 'NAND'):
        prefix = product.lower()
        cross = base['factors'][product]['prior'] * getattr(req, prefix + '_p') * getattr(req, prefix + '_q') / 10000
        bridge.append(dict(key=prefix + '_pq', sales=cross, profit=cross * (1 - base['rate'] / 100)))
    bridge.append(dict(key='sales_cost', sales=D(0), profit=-delta['매출'] * req.cost_pp / 100))
    if sum((row['sales'] for row in bridge)) != delta['매출'] or abs(sum((row['profit'] for row in bridge)) - delta['영업이익']) > D('1e-16'):
        raise ValueError('영향 분해와 총 증감의 합계가 일치하지 않습니다.')
    gaps = {label: base['values'][label] - value(label) for label in ('매출', '영업이익')}
    return dict(base=base, changed=changed, delta=delta, gaps=gaps, inputs=req, bridge=bridge, bridge_formula='single-factor-plus-cross-v1', ds=ds, previous=actuals, formula='qoq-index-v1', unit='십억원')

def sales_reconciliation(result, held=()):
    """Decompose the difference to DS without treating its estimates as added revenue."""
    from hashlib import sha256
    import json
    ds = result['ds']
    req = result['inputs']
    pin = 'c8ed700619be15b2664fcfcbe4b47af45561139074415ef70d3b207e7bfe8db3'
    if sha256(json.dumps(ds, sort_keys=True).encode()).hexdigest() != pin or ds['published'] > req.day.isoformat() or result['formula'] != 'qoq-index-v1' or (result['unit'] != '십억원'):
        raise ValueError('제품 매출 대조 원문 또는 기준일 불일치')
    labels = ('DRAM 매출', 'NAND 매출', '기타 매출', '매출')
    blocked = [key for key in held if key != '영업이익']
    if blocked:
        return dict(state='held', held=blocked)

    def source(key):
        return D(ds['values'][key]['value'])
    products = ('DRAM', 'NAND', '기타')
    bases = result['base']['values']
    changed = result['changed']['values']
    expected = set(products) | {'매출', '매출원가', '판관비', '영업이익'}
    if any((set(values) != expected for values in (bases, changed, result['delta']))):
        raise ValueError('제품 구성 불일치')
    rows = []
    for name, label in zip(products, labels):
        base = after = published = source(label)
        if name != '기타':
            prior = source(name + ' 전기매출')
            p = source(name + ' ASP')
            q = source(name + ' 출하')
            base = prior * (100 + p) * (100 + q) / 10000
            after = prior * (100 + p + getattr(req, name.lower() + '_p')) * (100 + q + getattr(req, name.lower() + '_q')) / 10000
        if bases[name] != base or changed[name] != after or result['delta'][name] != after - base:
            raise ValueError('제품 매출 재계산 불일치')
        rows.append(dict(product=name, label=label, published=published, base=base, changed=after, model_gap=base - published, shock=after - base, total_gap=after - published))
    totals = {key: sum((row[key] for row in rows)) for key in ('published', 'base', 'changed', 'model_gap', 'shock', 'total_gap')}
    if totals['published'] != source('매출') or totals['base'] != bases['매출'] or totals['changed'] != changed['매출'] or (totals['shock'] != result['delta']['매출']) or (totals['model_gap'] != result['gaps']['매출']) or (totals['total_gap'] != totals['model_gap'] + totals['shock']):
        raise ValueError('제품 합산 또는 비교 차이 불일치')
    return dict(state='verified', rows=rows, totals=totals, formula='ds-product-gap-v1')

def sales_outcome(model, review, held=()):
    """Identity only: actual minus published = baseline spread + adjustment + remaining gap."""
    day = model['inputs'].day
    cutoff = review['review_day']
    state = 'pending' if cutoff < date(2024, 10, 24) else 'announced' if cutoff < date(2024, 11, 14) else 'filed'
    if review['day'] != day or cutoff < day or review['state'] != state or (review['scope'] != '연결') or (review['q'] != '2024Q3') or (review['unit'] != '십억원') or (review['forecast_skill'] is not False):
        raise ValueError('실적 확인 시점 또는 범위 불일치')
    if state == 'pending':
        return {'state': 'pending'}
    if '매출' in held:
        return {'state': 'held'}
    totals = sales_reconciliation(model)['totals']
    m = review['metrics']['sales']
    source = review['sources']['sales']
    if state == 'filed':
        if source['receipt'] != '20241114001712' or source['published'] != '2024-11-14' or source['cell']['span'] != '3개월' or (source['q'] != '2024Q3') or (source['cell']['raw'] != '17,573,069') or (source['cell']['value'] != 17573069) or (m['actual'] != D(source['cell']['value']) / 1000):
            raise ValueError('분기보고서 매출 확인 필요')
    elif source['url'] != 'https://news.skhynix.co.kr/3q-2024-business-results/' or source['published'] != '2024-10-24' or source['issuer'] != 'SK하이닉스' or (source['unit'] != '억 원') or (source['period'] != '2024년 3분기') or (source['amount'] != 175731) or (m['actual'] != D(source['amount']) / 10):
        raise ValueError('회사 발표 매출 확인 필요')
    gap = m['actual'] - totals['published']
    residual = m['changed_gap']
    if m['actual'] != review['actual']['sales'] or m['base'] != totals['base'] or m['changed'] != totals['changed'] or (m['base_gap'] != m['actual'] - m['base']) or (gap != totals['model_gap'] + totals['shock'] + residual):
        raise ValueError('실제 매출과 전망 차이 대조 실패')
    return dict(state=state, published=totals['published'], model_gap=totals['model_gap'], shock=totals['shock'], residual=residual, actual_minus_published=gap, product_actuals=False, formula='sales-outcome-v1')

def broker_bridge(day, ds, actuals, kyobo):
    """DS minus Kyobo on common inputs, with separate published forecast differences."""
    fields = {'dram_p': 'DRAM ASP', 'dram_q': 'DRAM 출하', 'nand_p': 'NAND ASP', 'nand_q': 'NAND 출하'}
    metrics = ('매출', '영업이익')
    for source, key in ((ds, 'ds'), (kyobo, 'kyobo')):
        if not source or source['published'] > day.isoformat():
            return dict(available=False)
        if source['id'] != key or source['issuer'] != 'SK하이닉스':
            raise ValueError('추정 출처 불일치')
        for name in (*fields.values(), *metrics):
            cell = source['values'][name]
            if cell['period'] != '3Q24E' or cell['unit'] != ('십억원' if name in metrics else '% QoQ'):
                raise ValueError('추정 기간 또는 단위 불일치')
    for label, period in (('DRAM 전기매출', '2Q24'), ('NAND 전기매출', '2Q24'), ('기타 매출', '3Q24E')):
        field = ds['values'][label]
        if field['period'] != period or field['unit'] != '십억원':
            raise ValueError('공통 매출 기준 불일치')
    if set(actuals) != {'매출', '매출원가', '판관비'}:
        raise ValueError('공통 원가 근거 누락')
    for label, fact in actuals.items():
        if fact['published'] > day.isoformat():
            return dict(available=False)
        if fact['metric'] != label or fact['scope'] != '연결' or fact['issuer'] != 'SK하이닉스' or (fact['unit'] != '백만원') or (fact['period'] != '3개월') or (fact['start'] != '2024-04-01') or (fact['end'] != '2024-06-30') or (fact['receipt'] != '20240814001887'):
            raise ValueError('공통 원가 근거 불일치')
    before = {k: D(kyobo['values'][label]['value']) for k, label in fields.items()}
    after = {k: D(ds['values'][label]['value']) for k, label in fields.items()}
    offsets = {k: before[k] - after[k] for k in fields}
    model = calculate(ds, actuals, Scenario(day=day, **offsets))
    old, new = (model['changed'], model['base'])
    margin = 1 - new['rate'] / 100
    effects = []
    for product in ('DRAM', 'NAND'):
        p, q = (product.lower() + '_p', product.lower() + '_q')
        price, volume = (-offsets[p] / 100, -offsets[q] / 100)
        prior = old['factors'][product]['prior']
        for key, change in ((p, prior * price * (1 + before[q] / 100)), (q, prior * volume * (1 + before[p] / 100)), (product.lower() + '_pq', prior * price * volume)):
            effects.append(dict(key=key, sales=change, profit=change * margin))
    totals = {}
    for label, col in zip(metrics, ('sales', 'profit')):
        published = D(ds['values'][label]['value']) - D(kyobo['values'][label]['value'])
        start, end = (old['values'][label], new['values'][label])
        change = end - start
        if abs(sum((e[col] for e in effects)) - change) > D('1e-16'):
            raise ValueError('출처별 효과 합계 불일치')
        totals[label] = dict(before=start, after=end, modeled_change=change, published_change=published, unexplained=published - change)
    return dict(available=True, mode='common_basis_simulation', day=day, unit='십억원', formula='kyobo-to-ds-pq-v1', reports=[kyobo, ds], previous=actuals, assumptions=[dict(key=k, label=v, before=before[k], after=after[k], change_pp=-offsets[k]) for k, v in fields.items()], effects=effects, totals=totals, causal_attribution=False)

LABEL = '유형자산의 취득'

def derive_payments(base, visible):
    from datetime import datetime, timezone
    output = []
    for ref, row in zip(base, visible, strict=True):
        q, cell = (row['q'], row['cell'])
        if any((row[k] != ref[k] for k in ('q', 'receipt', 'published'))) or cell['period'] != ref['cells']['sales_ytd']['period'] or cell['unit'] != '백만원' or (cell['label'] != LABEL) or (type(cell['value']) is not int) or (cell['value'] >= 0) or (cell['raw'] != f"({-cell['value']:,})"):
            raise ValueError('지급 근거와 기준 공시 불일치')
        sources = [row]
        flow = cell['value']
        if not q.endswith('1'):
            prior = visible[len(output) - 1] if output else None
            if not prior or prior['q'] != q[:-1] + str(int(q[-1]) - 1) or prior['published'] >= row['published']:
                raise ValueError('직전 누적 공시 불일치')
            sources.append(prior)
            flow -= prior['cell']['value']
        if flow > 0:
            raise ValueError('누적 지급 감소 검토 필요')
        times = [datetime.fromisoformat(s['source']['collected']) for s in sources]
        if any((t.tzinfo is None for t in times)):
            raise ValueError('원문 수집 시각대 확인 필요')
        output.append(dict(q=q, issuer='SK하이닉스', scope='연결', unit='백만원', metric=LABEL, period='3개월', cash_flow=flow, paid=-flow, published=row['published'], basis='filing_date_reconstruction', last_source_collected=max(times).astimezone(timezone.utc).isoformat(), method='reported' if len(sources) == 1 else 'ytd_less_prior_ytd', sources=sources))
    return output

KST = timezone(timedelta(hours=9))

def collected_at(value):
    instant = datetime.fromisoformat(value)
    if instant.tzinfo is None:
        raise ValueError('원문 확보 시간대 누락')
    return instant.astimezone(KST)

def target(q, section, cell, *, safe=''):
    raw = quote(cell['raw'], safe=safe)
    prefix = raw + '-,' if q.endswith('Q1') and cell['col'] == 3 and (cell['span'] == '누적') else ''
    return section['url'] + '#:~:text=' + prefix + raw

def interim_result(day, basis, rows):
    """Filter the reviewed snapshot at KST day end, including prior-payment dependencies."""
    if type(day) is not date or basis not in ('published', 'collected'):
        raise ValueError('조회일 또는 기준 오류')
    items = []
    for row in rows:
        if date.fromisoformat(row['published']) > day:
            break
        if basis == 'collected' and collected_at(row['collected']).date() > day:
            break
        if row['paid_sources'] != [row['q']] + ([items[-1]['q']] if items else []):
            raise ValueError('유형자산 지급 근거 순서 불일치')
        items.append(row)
    return dict(day=day.isoformat(), basis=basis, precision='day', timezone='Asia/Seoul', issuer='SK하이닉스', unit='백만원', scope='연결', rows=items)

def interim_statements(snapshot, day):
    """Reconcile a contiguous, publication-limited series for read-only comparisons."""
    if snapshot['day'] != day.isoformat() or snapshot['basis'] != 'published':
        raise ValueError('분기 조회 기준 불일치')
    rows = []
    for i, row in enumerate(snapshot['rows']):
        if row['q'] != f'2026Q{i + 1}' or i >= 3 or date.fromisoformat(row['published']) > day or (i and row['published'] <= rows[-1]['published']):
            raise ValueError('중간 공시 순서 또는 기준일 불일치')
        cells = row['cells']
        item = dict(row, scope=snapshot['scope'], unit=snapshot['unit'], main='https://dart.fss.or.kr/dsaf001/main.do?rcpNo=' + row['receipt'])
        for key in ('sales', 'cost', 'sga', 'profit', 'inventory'):
            item[key] = cells[key]['value']
            if key != 'inventory':
                prior = snapshot['rows'][i - 1]['cells'][key + '_ytd']['value'] if i else 0
                item[key + '_gap'] = item[key] + prior - cells[key + '_ytd']['value']
                if item[key + '_gap']:
                    raise ValueError('당기 손익 누적 대조 실패')
        item['reconciliation'] = item['sales'] - item['cost'] - item['sga'] - item['profit']
        item.update(prior_receipt=None, method='reported_3m')
        for key in ('sales', 'cost', 'sga', 'profit', 'inventory'):
            quarter_reference(item, key)
            if key != 'inventory':
                quarter_reference(item, key + '_ytd')
        rows.append(item)
    return rows

def ir_result(snapshot, day, quarter, metric, period):
    """The IR desk uses historical filing dates, with acquisition time disclosed."""
    rows = [r for r in interim_statements(snapshot, day) if r['q'] == quarter]
    result = quarter_evidence(rows, day, quarter, metric, period)
    if result:
        result.update(basis='published', collected=rows[0]['collected'])
    return result

def preliminary_result(day, basis, releases, regular):
    if type(day) is not date or basis not in ('published', 'collected') or regular['basis'] != basis or (regular['day'] != day.isoformat()) or (regular['issuer'] != 'SK하이닉스') or (regular['scope'] != '연결') or (regular['unit'] != '백만원'):
        raise ValueError('잠정·정기 공시 비교 범위 불일치')
    reports = {row['q']: row for row in regular['rows']}
    if len(reports) != len(regular['rows']):
        raise ValueError('정기보고서 판본 중복')
    rows = []
    for i, item in enumerate(releases, 1):
        q = item['q']
        published = date.fromisoformat(item['published'])
        if published > day:
            continue
        stamps = [collected_at(item[k]) for k in ('main_collected', 'collected')]
        ready = max(stamps)
        if basis == 'collected' and ready.date() > day:
            continue
        if i > 3 or q != f'2026Q{i}' or item['end'] != ('2026-03-31', '2026-06-30', '2026-09-30')[i - 1] or (item['start'] != ('2026-01-01', '2026-04-01', '2026-07-01')[i - 1]) or (item['end'] >= item['published']) or (min(stamps).date() < published) or any((item[k] != regular[k] for k in ('scope', 'unit', 'issuer'))) or (not item['receipt'].startswith(published.strftime('%Y%m%d'))) or (item['url'] != 'https://dart.fss.or.kr/report/viewer.do?rcpNo=' + item['receipt'] + '&dcmNo=' + item['version'] + '&eleId=0&offset=0&length=0&dtd=HTML'):
            raise ValueError('잠정 공시 분기·공개일·접수번호 확인 필요')
        report = reports.get(q)
        filed = None
        if report:
            if not published < date.fromisoformat(report['published']) <= day or (basis == 'collected' and collected_at(report['collected']).date() > day):
                raise ValueError('정기보고서 조회 시점 오류')
            filed = {k: report[k] for k in ('receipt', 'published', 'collected')}
            filed.update(cells={}, difference={})
        for key in ('sales', 'profit'):
            cell = item['cells'][key]
            position = (cell['label'], cell['table'], cell['row'], cell['col'])
            expected = ('매출액', 2, 5, 3) if key == 'sales' else ('영업이익', 2, 7, 3)
            if position != expected or cell['raw'] != f"{cell['value']:,}" or cell['link'] != item['url'] + '#:~:text=' + quote(cell['raw']):
                raise ValueError('잠정 실적 원문 불일치')
            if report:
                actual = report['cells'][key]
                section = report['sections'][actual['section']]
                if actual['span'] != '3개월' or item['end'].replace('-', '.') not in actual['period'] or actual['raw'] != f"{actual['value']:,}" or (actual['link'] != target(q, section, actual)) or (not section['url'].startswith('https://dart.fss.or.kr/report/viewer.do?rcpNo=' + report['receipt'] + '&')):
                    raise ValueError('정기보고서 당기 실적 원문 불일치')
                filed['cells'][key] = dict(actual, sha256=section['sha256'])
                filed['difference'][key] = actual['value'] - cell['value']
        rows.append(dict(item, ready=ready.isoformat(), filed=filed))
    return dict(day=day.isoformat(), basis=basis, timezone='Asia/Seoul', precision='day', issuer='SK하이닉스', scope='연결', unit='백만원', rows=rows)

def filing_wording(text):
    """Strip only terminal requests. Preserve issuer, period, metric and scope tokens."""
    text = amount_wording(text)
    return re.sub('(?:은|는|이|(?<!원)가|을|를|만)?\\s*(?:좀\\s*)?(?:알려\\s*(?:줘요?|주세요)|보여\\s*(?:줘요?|주세요)|확인\\s*(?:해\\s*(?:줘요?|주세요)|부탁(?:해요?|드립니다|합니다))|볼\\s*수\\s*있을까(?:요)?|얼마(?:야|였어(?:요)?|였나요|인가요|였습니까|입니까)?)\\s*[?？.!]*\\s*$', '', text).strip()

def filing_period(text):
    """Map half-year flows and explicit year-to-date endpoints to one period."""
    text = re.sub('(?<!\\d)([1-4])\\s*[Qq]\\s*((?:20)?2[1-6])(?!\\d)', '\\2Q\\1', text)
    half = '(?<!\\d)((?:20)?2[1-6])\\s*년?\\s*상반기'
    until = '((?<!\\d)(?:20)?2[1-6]\\s*년?\\s*(?:[1-4]\\s*분기|[Qq][1-4]))\\s*(?:말\\s*)?까지'
    if not (re.search(half, text) or re.search(until, text)):
        return text
    if re.search('3\\s*개월|당분기|석\\s*달|세\\s*개월|연간|하반기|부터', text):
        return None
    if re.search('재고|인벤토리|inventory', text, re.I):
        if re.search(half + '\\s*말', text):
            return re.sub(half + '\\s*말', '\\1년 2분기 말', text)
        return None
    text = re.sub(half, '\\1년 2분기 ', text)
    text = re.sub(until, '\\1 ', text)
    return text if re.search('누적|누계', text) else text + ' 누적'

def filing_search(day, text, issuer, issuers):
    text, loss = loss_wording(quarter_phrasing(text))
    compact = re.sub('\\s+', '', re.sub('(?<!\\d)000660(?!\\d)', 'sk하이닉스', text.lower()))
    if not re.search('202[1-6]|2[1-6]년|2[1-6]q[1-4]|[1-4]q2[1-6]', compact):
        return None
    qualifiers = re.findall('잠정(?:치|실적)?|정기보고서|분기보고서|반기보고서|사업보고서', compact)
    infer = not qualifiers
    if infer:
        if issuer and issuer != 'SK하이닉스' or not re.search('(?<!\\d)(?:20)?2[1-6]년?(?:q[1-4]|[1-4]분기|[1-4]q|상반기)|[1-4]q(?:20)?2[1-6](?!\\d)', compact):
            return None
        if re.search('발표|확정|예상|전망|계획|추정|비교|차이|말고|제외|아닌|별도', compact):
            return None
        qualifiers = ['정기보고서']

    def result(status, items=None):
        return dict(mode='filing_cell', status=status, items=items or [], issuers=issuers)
    if issuer and issuer != 'SK하이닉스':
        return result('issuer_mismatch')
    if len(qualifiers) != 1 or re.search('말고|제외|아닌|비교|확정|차이|전망|추정', compact):
        return result('clarify')
    provisional = qualifiers[0].startswith('잠정')
    cleaned = re.sub('잠정\\s*(?:치|실적(?:\\s*중)?)?|(?:정기|분기|반기|사업)\\s*보고서(?:에서|상(?=\\s|$))?', ' ', filing_wording(text))
    cleaned = re.sub('공정\\s*공시', '공시', cleaned)
    cleaned = filing_period(cleaned)
    if cleaned is None:
        return result('clarify')
    implicit = {'사업보고서': 'Q4', '반기보고서': 'Q2'}.get(qualifiers[0])
    if implicit and (not re.search('분기|상반기|[1-4]q|q[1-4]', compact)):
        if '3개월' in compact:
            return result('clarify')
        cleaned = re.sub('(?<!\\d)((?:20)?2[1-6])\\s*년?(?!\\d)', '\\1' + implicit + ' ', cleaned.replace('연간', '') if implicit == 'Q4' else cleaned)
        if '재고' not in cleaned and (not re.search('누적|누계', compact)):
            cleaned += ' 누적'
    cash = cash_request(cleaned, '연결')
    if cash:
        if provisional or cash['state'] != 'request':
            return None if infer else result('unsupported')
        args = (cash['q'], '유형자산 취득 지급액', cash['period'])
    else:
        intent = interpret(cleaned, day, '연결')
        args = quarter_request(intent, cleaned, day, allow_indexed=True)
    if not args and infer:
        return None
    if not args or not re.fullmatch('202[1-5]Q[1-4]|2026Q[1-3]', args[0]):
        return result('unsupported')
    q, metric, span = args
    kind = {'2': '반기보고서', '4': '사업보고서'}.get(q[-1], '분기보고서')
    if loss and (provisional or metric != '영업이익'):
        return result('unsupported')
    if not provisional and qualifiers[0] not in ('정기보고서', kind):
        return result('document_mismatch')
    if cash:
        recent = q.startswith('2026')
        payment = cash_result(cash, day, [] if recent else cash_purchases.reviewed(), interim_view.view(day, 'published')['rows'] if recent else [])
        if payment['state'] != 'verified':
            return result('not_visible')
        refs = payment['sources']
        stamps = [collected_at(r['section']['collected']) for r in refs]
        if any((stamp.date().isoformat() < ref['published'] for stamp, ref in zip(stamps, refs))):
            raise ValueError('지급 원문 확보 시각 불일치')
        ready = max(stamps).isoformat()
        item = dict(key='cash-' + refs[0]['receipt'] + '-' + span, issuer=payment['issuer'], kind='DART 연결 · ' + kind, title=q + ' ' + metric + ' ' + span, excerpt='', unit=payment['unit'], payment=payment, published=payment['published'], available=ready[:10], collected=ready, basis='published', warning='전사 현금 유출 · 개별 장비 계약 지급액이나 투자 계획과 구분', matches=[q, metric, kind], cautions=[], automatic_use=False)
        return result('verified', [item])
    evidence = None
    if provisional:
        if not q.startswith('2026') or metric not in ('매출', '영업이익') or span != '3개월' or re.search('누계|누적', compact):
            return result('unsupported')
        snapshot = preliminary_result(day, 'published', preliminary.reviewed(), interim_result(day, 'published', []))
        row = next((r for r in snapshot['rows'] if r['q'] == q), None)
        if not row:
            return result('not_visible')
        cell = row['cells']['sales' if metric == '매출' else 'profit']
        digest, ready = (row['sha256'], row['ready'])
        kind = '잠정 공시'
    elif not q.startswith('2026'):
        evidence = quarter_evidence(quarter_costs.history(day), day, *args)
        if not evidence:
            return result('not_visible')
        refs = evidence['sources'] + (evidence['gap_check'] or {}).get('sources', [])
        for ref in refs:
            ref['cell']['link'] = target(ref['q'], ref['section'], ref['cell'], safe='()')
        ready = max((collected_at(ref['section']['collected']) for ref in refs)).isoformat()
        row = refs[0]
        cell = row['cell']
        digest = row['section']['sha256']
    else:
        report = interim_view.ir_result(interim_view.view(day, 'published'), day, *args)
        if not report:
            return result('not_visible')
        row, = report['sources']
        cell = row['cell']
        if cell['link'] != target(q, row['section'], cell):
            raise ValueError('정기 공시 원문 위치 불일치')
        digest, ready = (row['section']['sha256'], report['collected'])
    if loss and (evidence['value'] if evidence else cell['value']) >= 0:
        return result('clarify')
    item = dict(key='cell-' + row['receipt'] + '-' + metric + '-' + span, issuer='SK하이닉스', kind='DART 연결 · ' + kind, title=q + ' ' + metric + ' ' + span, excerpt='', cell=cell, receipt=row['receipt'], url=cell['link'], unit='백만원', locator=f"표 {cell['table']} · {cell['row']}행 {cell['col']}열", published=row['published'], available=ready[:10], collected=ready, basis='published', digest=digest, digest_scope='원문', warning='잠정치 · 결산 시 변경 가능' if provisional else '', matches=[q, metric, kind], cautions=[], automatic_use=False)
    if evidence:
        item['evidence'] = evidence
        if evidence['method'] == 'annual_less_q3_ytd':
            for field in ('cell', 'url', 'locator', 'digest', 'digest_scope', 'receipt'):
                del item[field]
            item['warning'] = '4분기 계산값 · 연간 누적에서 3분기 누적 차감'
    return result('verified', [item])

preliminary=NS(reviewed=lambda:data['preliminary'])

interim_view=NS(view=lambda day,basis:interim_result(day,basis,data['interim']),ir_result=ir_result)

def release_notice(q, day):
    quarter_end = f'{q[:4]}-' + ('03-31', '06-30', '09-30', '12-31')[int(q[-1]) - 1]
    state = 'ended' if day.isoformat() >= quarter_end else 'open'
    evidence = None
    if q == '2024Q3':
        item = release.lookup(dict(unsupported=False, ambiguous=False, forecast_only=False, metric='매출', scope='연결', end='2024-09-30', preferred='3개월'), day)
        if item:
            state = 'announced'
            evidence = {k: item[k] for k in ('published', 'url', 'locator', 'excerpt_sha256')}
    return dict(state=state, quarter_end=quarter_end, evidence=evidence, backtest=False)

def next_quarter(q):
    return f'{int(q[:4]) + 1}Q1' if q.endswith('4') else q[:5] + str(int(q[-1]) + 1)

def statement_source(rows, row, cutoff):
    """Attach only the additional cells required to reproduce disclosed gaps."""
    checks = {}
    fields = {'sales': '매출', 'cost': '매출원가', 'sga': '판관비', 'profit': '영업이익'}
    for key, label in fields.items():
        if not row[key + '_gap']:
            continue
        result = quarter_evidence(rows, cutoff, row['q'], label, '3개월')
        if not result or not result['gap_check'] or result['value'] != row[key]:
            raise ValueError('분기 누적 차감 대조 근거가 없습니다.')
        checks[key] = result['gap_check']
    return dict(row, gap_checks=checks) if checks else row

def cash_anchor(rows, payments, day, anchor_q):
    """Historical context only. Keep both the v1 simulation and its saved digest unchanged."""
    visible = [r for r in rows if r['published'] <= day.isoformat()]
    if not visible or visible[-1]['q'] != anchor_q:
        return dict(available=False)
    anchor = visible[-1]
    matches = [r for r in payments if r['q'] == anchor_q and r['published'] <= day.isoformat()]
    if not matches:
        return dict(available=False)
    if len(matches) != 1:
        raise ValueError('지급액 판본 중복')
    actual = matches[0]
    n = 1 if anchor_q.endswith('1') else 2
    if actual['published'] != anchor['published'] or actual['scope'] != anchor['scope'] or actual['unit'] != anchor['unit'] or (actual['period'] != '3개월') or (len(actual['sources']) != n) or (len(visible) < n):
        raise ValueError('지급액 기준 불일치')
    flow = 0
    for i, ref in enumerate(actual['sources']):
        statement = visible[-1 - i]
        if any((ref[k] != statement[k] for k in ('q', 'receipt', 'published'))) or ref['cell']['period'] != statement['cells']['sales_ytd']['period']:
            raise ValueError('지급액 원문 불일치')
        flow += ref['cell']['value'] * (-1 if i else 1)
    if flow > 0 or actual['cash_flow'] != flow or actual['paid'] != -flow:
        raise ValueError('지급액 산식 불일치')
    return dict(available=True, day=day, anchor_q=anchor_q, actual=actual, mode='historical_cash_only', applied_to_projection=False)

def review_statements(day, include_interim):
    if type(include_interim) is not bool:
        raise ValueError('추가 공시 사용 여부 확인 필요')
    if not include_interim:
        return []
    return interim_statements(interim_view.view(day, 'published'), day)

def review_payments(outcomes):
    flows = []
    for row in outcomes:
        cell = row['cells']['outflow']
        section = row['sections'][cell['section']]
        if cell['section'] != 2 or cell['span'] != '누적' or cell['link'] != section['url'] + '#:~:text=' + quote(cell['raw'], safe='') or (not section['url'].startswith('https://dart.fss.or.kr/report/viewer.do?rcpNo=' + row['receipt'] + '&')):
            raise ValueError('지급액 출처 확인 필요')
        flows.append(dict(q=row['q'], receipt=row['receipt'], published=row['published'], cell=cell, source=section, link=cell['link']))
    payments = derive_payments(outcomes, flows)
    for row, actual in zip(outcomes, payments, strict=True):
        if row['paid'] != actual['paid'] or row['paid_sources'] != [s['q'] for s in actual['sources']]:
            raise ValueError('지급액 판본 대조 실패')
    return payments

def cash_review(rows, payments, day, anchor_q, review_day, horizon, outcomes=()):
    """Return only the reported payments for the original projection window."""
    if review_day < day or type(horizon) is not int or (not 1 <= horizon <= 4):
        raise ValueError('결과 확인일 또는 분기 수를 확인하세요.')
    visible = [r for r in rows if r['published'] <= day.isoformat()]
    if not visible or visible[-1]['q'] != anchor_q:
        return dict(available=False)
    known = {r['q']: r for r in rows if r['published'] <= review_day.isoformat()}
    if any((r['published'] > review_day.isoformat() or r['q'] in known for r in outcomes)):
        raise ValueError('사후 지급 공시 범위 불일치')
    extra = {r['q']: r for r in outcomes}
    if len(extra) != len(outcomes):
        raise ValueError('사후 지급 공시 중복')
    combined = rows + list(outcomes)
    payments = payments + review_payments(outcomes)
    result = []
    q = anchor_q
    for _ in range(horizon):
        q = next_quarter(q)
        statement = known.get(q) or extra.get(q)
        if q in extra and statement['published'] <= day.isoformat():
            result.append(dict(q=q, status='already_reported', actual=None, published=statement['published']))
            continue
        actual = None
        if statement:
            published = date.fromisoformat(statement['published'])
            if published <= day:
                raise ValueError('지급 공시일 확인 필요')
            match = cash_anchor(combined, payments, published, q)
            if match['available']:
                actual = match['actual']
        result.append(dict(q=q, actual=actual, status='reported' if actual else 'unavailable'))
    return dict(available=True, day=day, review_day=review_day, anchor_q=anchor_q, mode='historical_cash_only', rows=result)

def project(rows, day, steps):
    if not 1 <= len(steps) <= 4:
        raise ValueError('1~4개 분기를 지정하세요.')
    visible_rows = [r for r in rows if r['published'] <= day.isoformat()]
    if not visible_rows:
        return {'available': False}
    anchor = visible_rows[-1]
    if anchor['sales'] <= 0 or anchor['reconciliation'] or anchor['scope'] != '연결' or (anchor['unit'] != '백만원'):
        raise ValueError('기준 손익을 확인하세요.')
    refs = [statement_source(visible_rows, anchor, day)]
    if anchor['prior_receipt']:
        if len(visible_rows) < 2 or visible_rows[-2]['receipt'] != anchor['prior_receipt']:
            raise ValueError('연간 차감 근거가 없습니다.')
        refs.insert(0, visible_rows[-2])
    base = {k: D(anchor[k]) for k in ('sales', 'cost', 'sga', 'profit')}
    q = anchor['q']
    price = volume = D(1)
    rate_change = expense_change = D(0)
    projection = []
    for step in steps:
        q = next_quarter(q)
        price *= 1 + step['price_pct'] / 100
        volume *= 1 + step['volume_pct'] / 100
        rate_change += step['cost_pp'] / 100
        expense_change += step['sga_delta']
        sales = base['sales'] * price * volume
        rate = base['cost'] / base['sales'] + rate_change
        sga = base['sga'] + expense_change
        if min(price, volume, rate, sga) < 0:
            raise ValueError(q + ' · 가격·물량·원가율·판관비는 음수가 될 수 없습니다.')
        cost = base['cost'] * price * volume + sales * rate_change
        values = dict(sales=sales, cost=cost, sga=sga, profit=sales - cost - sga)
        delta = {k: v - base[k] for k, v in values.items()}
        gross = base['sales'] - base['cost']
        bridge = dict(price=gross * (price - 1), volume=gross * (volume - 1), interaction=gross * (price - 1) * (volume - 1), cost_rate=-sales * rate_change, sga=-expense_change)
        if abs(sum(bridge.values()) - delta['profit']) > D('0.000001'):
            raise ValueError('손익 변동 합계 불일치')
        projection.append(dict(q=q, timing=release_notice(q, day), assumptions=step, price_index=price * 100, volume_index=volume * 100, cost_rate_pct=rate * 100, values=values, delta=delta, profit_bridge=bridge))
    return dict(available=True, mode='simulation', formula='consolidated-index-v1', day=day, anchor_q=anchor['q'], anchor_sources=refs, base=base, unit='백만원', scope='연결', projection=projection)

def profit_difference(simulated, actual):
    """Sequential decomposition. Reprice sales at simulated margin before changing costs."""
    sales = D(actual['sales'])
    base = simulated['sales']
    if sales <= 0 or base <= 0:
        return dict(available=False, reason='매출이 0 이하인 경우 원가율 비교를 보류합니다.')
    current_rate = D(actual['cost']) / sales
    base_rate = simulated['cost'] / base
    effects = {'sales': (sales - base) * (1 - base_rate), 'cost_rate': sales * (base_rate - current_rate), 'sga': simulated['sga'] - D(actual['sga'])}
    gap = D(actual['profit']) - simulated['profit']
    if abs(sum(effects.values()) - gap) > D('0.000001'):
        raise ValueError('사후 손익 차이 분해 불일치')
    return dict(available=True, formula='sales-first-v1', effects=effects, total=gap, simulated_rate_pct=base_rate * 100, actual_rate_pct=current_rate * 100, price_effect=None, volume_effect=None)

def q3_actual(day, rows):
    """Only expose 3Q24 consolidated results at the precision already published."""
    if day < date(2024, 10, 24):
        return dict(state='pending', actual={}, sources={})
    filed = day >= date(2024, 11, 14)
    actual = {}
    sources = {}
    for key, label in (('sales', '매출'), ('profit', '영업이익'), ('cost', '매출원가'), ('sga', '판관비')):
        if filed:
            item = quarter_evidence(rows, day, '2024Q3', label, '3개월')
            if not item or item['sources'][0]['receipt'] != '20241114001712' or item['published'] != '2024-11-14':
                raise ValueError('분기보고서 확인 필요')
            actual[key] = D(item['value']) / 1000
            sources[key] = item['sources'][0]
        elif key in ('sales', 'profit'):
            item = release.lookup(dict(unsupported=False, ambiguous=False, forecast_only=False, metric=label, scope='연결', end='2024-09-30', preferred='3개월'), day)
            if not item or item['published'] != '2024-10-24' or item['unit'] != '억 원':
                raise ValueError('회사 발표 확인 필요')
            actual[key] = D(item['amount']) / 10
            sources[key] = item
    if filed and actual['sales'] - actual['cost'] - actual['sga'] != actual['profit']:
        raise ValueError('실제 연결 손익 불일치')
    return dict(state='filed' if filed else 'announced', actual=actual, sources=sources)

def scenario_review(model, review_day, rows):
    """Retrospective comparison of two internal simulations, both frozen at the same cutoff."""
    day = model['inputs'].day
    if review_day < day:
        raise ValueError('실적 확인일이 가정 기준일보다 빠릅니다.')
    if model['formula'] != 'qoq-index-v1' or model['unit'] != '십억원' or model['ds']['id'] != 'ds' or (model['ds']['issuer'] != 'SK하이닉스') or (model['ds']['published'] > day.isoformat()) or (set(model['previous']) != {'매출', '매출원가', '판관비'}):
        raise ValueError('모의 기준 확인 필요')
    for name in ('DRAM ASP', 'DRAM 출하', 'NAND ASP', 'NAND 출하', 'DRAM 전기매출', 'NAND 전기매출', '기타 매출'):
        field = model['ds']['values'][name]
        if field['period'] != ('2Q24' if name.endswith('전기매출') else '3Q24E') or field['unit'] != ('십억원' if name.endswith('매출') else '% QoQ'):
            raise ValueError('모의 가정 단위 또는 기간 확인 필요')
    for label, fact in model['previous'].items():
        if fact['published'] > day.isoformat() or fact['issuer'] != 'SK하이닉스' or fact['receipt'] != '20240814001887' or (fact['metric'] != label) or (fact['scope'] != '연결') or (fact['unit'] != '백만원') or (fact['period'] != '3개월') or (fact['start'] != '2024-04-01') or (fact['end'] != '2024-06-30'):
            raise ValueError('모의 기준 공시 확인 필요')
    outcome = q3_actual(review_day, rows)
    result = dict(**outcome, mode='retrospective_simulation', day=day, review_day=review_day, q='2024Q3', unit=model['unit'], scope='연결', known_at_cutoff=day >= date(2024, 10, 24), forecast_skill=False, metrics={}, bridges={})
    if outcome['state'] == 'pending':
        return result
    actual = outcome['actual']
    labels = dict(sales='매출', cost='매출원가', sga='판관비', profit='영업이익')
    for key, value in actual.items():
        label = labels[key]
        base, changed = (model[side]['values'][label] for side in ('base', 'changed'))
        before, after = (value - base, value - changed)
        if abs(before - after - model['delta'][label]) > D('0.000001'):
            raise ValueError('모의 조정과 오차 변화 불일치')
        result['metrics'][key] = dict(base=base, changed=changed, actual=value, base_gap=before, changed_gap=after, absolute_error_reduction=abs(before) - abs(after))
    if outcome['state'] == 'filed':
        for side in ('base', 'changed'):
            simulated = {k: model[side]['values'][label] for k, label in labels.items()}
            result['bridges'][side] = profit_difference(simulated, actual)
    return result

def broker_review(day, comparison, rows):
    """Use announcement precision first, then only the filed three-month amounts."""
    if not comparison['available']:
        return dict(available=False)
    if str(comparison['day']) != day.isoformat() or comparison['formula'] != 'kyobo-to-ds-pq-v1' or [r['id'] for r in comparison['reports']] != ['kyobo', 'ds'] or any((r['published'] > day.isoformat() or r['published'] >= '2024-10-24' for r in comparison['reports'])):
        raise ValueError('전망 공개 기준 불일치')
    result = dict(available=True, day=day, q='2024Q3', unit='십억원', scope='연결', reviews=[], **q3_actual(day, rows))
    if result['state'] == 'pending':
        return result
    actual = result['actual']
    filed = result['state'] == 'filed'
    result.update(previous=comparison['previous'], model_formula=comparison['formula'])
    for report, side in zip(comparison['reports'], ('before', 'after'), strict=True):
        gaps = {}
        simulated = {}
        for key, label in (('sales', '매출'), ('profit', '영업이익')):
            published = D(report['values'][label]['value'])
            value = D(comparison['totals'][label][side])
            simulated[key] = value
            gaps[key] = dict(published=published, modeled=value, actual_minus_published=actual[key] - published, actual_minus_model=actual[key] - value, model_minus_published=value - published)
        factors = None
        if filed:
            previous = comparison['previous']
            rate = D(previous['매출원가']['raw'].replace(',', '')) / D(previous['매출']['raw'].replace(',', ''))
            simulated['cost'] = simulated['sales'] * rate
            simulated['sga'] = D(previous['판관비']['raw'].replace(',', '')) / 1000
            if abs(simulated['sales'] - simulated['cost'] - simulated['sga'] - simulated['profit']) > D('1e-16'):
                raise ValueError('공통 모형 손익 불일치')
            factors = profit_difference(simulated, actual)
        result['reviews'].append(dict(id=report['id'], forecast=report, gaps=gaps, model_profit_bridge=factors))
    return result

def known_preliminary(day, include):
    """Only releases already public when the assumptions were set, before the regular filing."""
    if not include or day.year < 2026:
        return {}
    snapshot = preliminary_result(day, 'published', preliminary.reviewed(), interim_view.view(day, 'published'))
    return {r['q']: dict(published=r['published'], receipt=r['receipt'], ready=r['ready'], cells=r['cells'], backtest=False) for r in snapshot['rows'] if r['filed'] is None}

def compare_path(rows, day, steps, review_day, outcomes=(), announced=None):
    """Only the frozen series enters project(). Additional outcomes are review-only."""
    if outcomes and any((r['q'] > '2025Q4' for r in rows)):
        raise ValueError('모의 기준에 사후 공시가 포함되어 있습니다.')
    if review_day < day:
        raise ValueError('결과 확인일은 모의 기준일 이후로 지정하세요.')
    path = project(rows, day, steps)
    if not path['available']:
        return path
    known = {r['q']: r for r in rows if r['published'] <= review_day.isoformat()}
    added = set()
    for outcome in outcomes:
        q = outcome['q']
        if q in known or q not in ('2026Q1', '2026Q2', '2026Q3') or date.fromisoformat(outcome['published']) > review_day:
            raise ValueError('사후 비교 공시 범위 불일치')
        known[q] = outcome
        added.add(q)
    matched = []
    for step in path['projection']:
        q = step['q']
        actual = known.get(q)
        row = dict(q=q, simulation=step['values'], timing=step['timing'], actual=None, difference=None, bridge=None, sources=[], status='unavailable')
        if announced and q in announced:
            notice = announced[q]
            if notice['published'] > day.isoformat() or notice['backtest'] is not False or (actual and actual['published'] <= day.isoformat()):
                raise ValueError('잠정 공시 시점 불일치')
            row['known_preliminary'] = notice
        if actual and actual['published'] <= day.isoformat() and (q in added):
            row['status'] = 'already_reported'
            row['published'] = actual['published']
            matched.append(row)
            continue
        if actual:
            if actual['published'] <= day.isoformat() or actual['reconciliation']:
                raise ValueError('실적 공개 시점 또는 원문 확인 필요')
            refs = [statement_source(rows, actual, review_day)]
            if actual['prior_receipt']:
                previous = known.get(q[:4] + 'Q3')
                if not previous or actual['prior_receipt'] != previous['receipt']:
                    raise ValueError('차감 근거 확인 필요')
                refs.insert(0, previous)
            values = {key: actual[key] for key in step['values']}
            difference = {key: D(value) - step['values'][key] for key, value in values.items()}
            row.update(actual=values, difference=difference, sources=refs, status='reported', bridge=profit_difference(step['values'], values))
        matched.append(row)
    return dict(available=True, mode='retrospective_simulation', day=day, review_day=review_day, anchor_q=path['anchor_q'], unit=path['unit'], rows=matched)

def combine_investment(path, case, first_quarter, incremental_only, schedule):
    """T+0 is explicitly rebased to the first simulated quarter, not today's date."""
    if incremental_only is not True or case.day != path['day']:
        raise ValueError('같은 기준일과 기존 가정에 포함되지 않은 증분 투자만 허용합니다.')
    steps = path['projection']
    if first_quarter != steps[0]['q']:
        raise ValueError('투자 시작 기준 분기를 다시 확인하세요.')
    rows = []
    flows = schedule['rows']
    if len(flows) != case.ready + case.life:
        raise ValueError('투자 일정 전체가 필요합니다.')
    for i, step in enumerate(steps):
        active = i < len(flows)
        flow = flows[i] if active else dict(t=i, **{k: D(0) for k in ('sales', 'ebit', 'spend', 'dep', 'book', 'tax', 'invested', 'recovery', 'flow', 'pv')})
        cash_cost = case.costs if active and i >= case.production else D(0)
        expected = flow['sales'] - cash_cost - flow['dep']
        fcff = expected - flow['tax'] + flow['dep'] - flow['spend'] - flow['invested'] + flow['recovery']
        if flow['t'] != i or expected != flow['ebit'] or fcff != flow['flow']:
            raise ValueError('투자 손익 또는 현금흐름 불일치')
        before = step['values']
        rows.append(dict(q=step['q'], before=before, increment=flow, cash_cost=cash_cost, combined_sales=before['sales'] + flow['sales'], combined_profit=before['profit'] + flow['ebit']))
    return dict(available=True, mode='simulation', unit=path['unit'], first_quarter=first_quarter, incremental_only=True, case=case, investment_formula=schedule['formula'], path=path, rows=rows, remaining_quarters=max(0, len(flows) - len(rows)))

def investment_bridge(result):
    """Reconcile the anchor-to-simulation profit delta and project-only cash separately."""
    path = result['path']
    anchor = path['base']['profit']
    rows = []
    cumulative = D(0)
    for step, row in zip(path['projection'], result['rows'], strict=True):
        if row['q'] != step['q'] or row['before'] != step['values']:
            raise ValueError('투자 분기 또는 기존 손익 불일치')
        flow = row['increment']
        operating = step['profit_bridge']
        project_effects = dict(sales=flow['sales'], cash_cost=-row['cash_cost'], depreciation=-flow['dep'])
        operating_total = sum(operating.values())
        project_total = sum(project_effects.values())
        delta = row['combined_profit'] - anchor
        if abs(operating_total - (row['before']['profit'] - anchor)) > D('0.000001') or project_total != flow['ebit'] or abs(operating_total + project_total - delta) > D('0.000001'):
            raise ValueError('통합 영업이익 증감 불일치')
        cash = dict(ebit=project_total, tax=-flow['tax'], depreciation=flow['dep'], capex=-flow['spend'], working=-flow['invested'], recovery=flow['recovery'])
        if sum(cash.values()) != flow['flow']:
            raise ValueError('증분 투자 현금흐름 불일치')
        cumulative += flow['flow']
        rows.append(dict(q=row['q'], operating=operating, project=project_effects, operating_total=operating_total, project_total=project_total, delta=delta, combined=row['combined_profit'], cash=cash, fcff=flow['flow'], cumulative_fcff=cumulative))
    return dict(formula='anchor-project-bridge-v1', anchor_q=path['anchor_q'], anchor_profit=anchor, unit=path['unit'], rows=rows)

def review_investment(result, comparison):
    if not comparison['available'] or result['path']['day'] != comparison['day'] or result['path']['anchor_q'] != comparison['anchor_q']:
        raise ValueError('모의 기준일과 기준 분기가 일치하지 않습니다.')
    reviewed = []
    for scenario, match in zip(result['rows'], comparison['rows'], strict=True):
        if scenario['q'] != match['q'] or scenario['before'] != match['simulation']:
            raise ValueError('대조 대상 손익이 일치하지 않습니다.')
        gaps = None
        if match['actual'] is not None:
            gaps = {}
            for key in ('sales', 'profit'):
                actual = D(match['actual'][key])
                before = actual - scenario['before'][key]
                after = actual - scenario['combined_' + key]
                gaps[key] = dict(actual=actual, before_gap=before, after_gap=after)
        row = dict(q=match['q'], status=match['status'], sources=match['sources'], gaps=gaps)
        if 'known_preliminary' in match:
            row['known_preliminary'] = match['known_preliminary']
        if match['status'] == 'already_reported':
            row['published'] = match['published']
        reviewed.append(row)
    return dict(review_day=comparison['review_day'], mode='retrospective_simulation', realized_project_effect=None, rows=reviewed)

FORMULA = 'incremental-fcff-v1'

def simulate(c):
    end = c.ready + c.life - 1
    rows = []
    book = balance = total = D(0)
    annual = 1 + c.discount / 100
    for t in range(end + 1):
        spend = c.capex if t == c.paid else D(0)
        book += spend
        dep = (book if t == end else c.capex / c.life) if t >= c.ready else D(0)
        book -= dep
        active = t >= c.production
        sales = c.price * c.quantity / 10 ** 6 if active else D(0)
        margin = sales - (c.costs if active else D(0))
        ebit = margin - dep
        tax = max(D(0), ebit) * c.tax / 100
        required = sales * c.working / 100
        invested = required - balance
        recovery = required if t == end else D(0)
        balance = required - recovery
        flow = ebit - tax + dep - spend - invested + recovery
        pv = flow / annual ** (D(t) / 4)
        total += pv
        rows.append(dict(t=t, spend=spend, dep=dep, book=book, sales=sales, ebit=ebit, tax=tax, invested=invested, recovery=recovery, flow=flow, pv=pv))
    return dict(npv=total, rows=rows, formula=FORMULA)

def validate_schedule(self):
    if not self.capex or not self.paid <= self.ready <= self.production < self.ready + self.life:
        raise ValueError('투자금과 집행·사용 가능·양산·종료 순서를 확인하세요.')
    return self

TARGETS = ('sales', 'profit')

MIN_TRAIN = 6

MIN_EVAL = 20

def fit(xs, ys, x):
    center, base = (mean(xs), mean(ys))
    denom = sum(((v - center) ** 2 for v in xs))
    slope = sum(((v - center) * (y - base) for v, y in zip(xs, ys))) / denom if denom else 0
    return dict(base=base, extra=base + slope * (x - center), slope=slope, center=center)

def scores(samples):
    errors = {}
    for model in ('base', 'extra'):
        residuals = [s[model] - s['actual'] for s in samples]
        errors[model] = dict(mae=mean(map(abs, residuals)), rmse=sqrt(mean((v * v for v in residuals))))
    errors['gain'] = {k: errors['base'][k] - errors['extra'][k] for k in ('mae', 'rmse')}
    return errors

def evaluate(rows, start=None, end=None):
    tests = []
    for t in range(MIN_TRAIN + 1, len(rows) - 1):
        target = rows[t + 1]
        if start and target['q'] < start or (end and target['q'] > end):
            continue
        if not rows[t]['published'] < target['published']:
            raise ValueError('공개일 순서 오류')
        xs = [rows[i]['inventory'] - rows[i - 1]['inventory'] for i in range(1, t + 1)]
        fold = dict(q=target['q'], origin=rows[t]['q'], asof=rows[t]['published'], n=t - 1, delta=xs[-1], published=target['published'])
        for k in TARGETS:
            ys = [rows[i + 1][k] - rows[i][k] for i in range(1, t)]
            params = fit(xs[:-1], ys, xs[-1])
            for m in ('base', 'extra'):
                params[m] += rows[t][k]
            fold[k] = dict(params, actual=target[k])
        tests.append(fold)
    metrics = {k: scores([s[k] for s in tests]) for k in TARGETS} if tests else {}
    return dict(tests=tests, metrics=metrics, small=len(tests) < MIN_EVAL, minimum=MIN_EVAL, history=rows)

defaults={'demand': '', 'commitment': '', 'shipment': '', 'stage': '', 'delay': '', 'driver': '', 'owner': '', 'unit': '', 'cause': '', 'base': ''}

ranges={'dram_p': (-100, 500, 4), 'dram_q': (-100, 500, 4), 'nand_p': (-100, 500, 4), 'nand_q': (-100, 500, 4), 'cost_pp': (-100, 500, 4), 'sga_delta': (-100000, 100000, 3)}

cap_ranges={'capex': (0, 1000000000, 4), 'paid': (0, 40, 0), 'ready': (0, 40, 0), 'production': (0, 40, 0), 'life': (1, 80, 0), 'price': (0, 1000000000, 4), 'quantity': (0, 1000000000, 0), 'costs': (0, 1000000000, 4), 'working': (0, 100, 4), 'tax': (0, 100, 4), 'discount': (0, 100, 4)}