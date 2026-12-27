import { nameMatch } from "./verification.js"

const header="ref,branch,representative,role,parent,married,separated,area,place"
const parentRoles=new Map([
  ["bhanja",["cheli"]],["bhanji",["cheli"]],
  ["son",["bhanja","bhanji"]],["daughter",["bhanja","bhanji"]]
])
const normalize=name=>name.trim().replace(/\s+/g," ").toLowerCase()

// A spreadsheet row may contain quoted commas and doubled quotes, never embedded newlines.
function fields(line,separator) {
  const cells=[]
  let value="",quoted=false,closed=false
  for(let i=0;i<line.length;i++){
    const c=line[i]
    if(quoted){
      if(c!=='"') value+=c
      else if(line[i+1]==='"'){value+='"';i++}
      else {quoted=false;closed=true}
    } else if(c===separator){
      cells.push(value.trim())
      value=""
      closed=false
    } else if(c==='"' && !value && !closed) quoted=true
    else if(closed || c==='"') return []
    else value+=c
  }
  return quoted ? [] : [...cells,value.trim()]
}

export function reviewSheet(text,data,t) {
  const lines=text.replace(/^\uFEFF/,"").split(/\r\n?|\n/)
  const separator=lines[0].includes("\t")?"\t":","
  const rows=[],errors=[],refs=new Map(),names=new Set()
  const branches=new Map(data.branches.map(b=>[b.number,b]))
  if(lines[0].split(separator).length!==9 || fields(lines[0],separator).join(",")!==header)
    return {rows,errors:[t("शीर्षक मिलेन। नमुना प्रयोग गर्नुहोस्।","Use the template header in the original order.")]}
  for(const [index,line] of lines.entries()){
    if(!index || !line.trim()) continue
    if(rows.length>=200) return {rows:[],errors:[t("बढीमा २०० घर","Maximum 200 households per batch.")]}
    const cells=fields(line,separator)
    const fail=message=>errors.push((index+1)+" · "+message)
    if(cells.length!==9){fail(t("९ वटा स्तम्भ चाहिन्छ।","Expected 9 columns."));continue}
    const [ref,number,representative,role,parent,married,separated,area,place]=cells
    const branch=Number(number),group=branches.get(branch)
    if(!/^[a-zA-Z0-9_-]{1,32}$/.test(ref)||refs.has(ref)) fail(t("सन्दर्भ गलत वा दोहोरियो।","Invalid or repeated ref."))
    if(!/^\d+$/.test(number)||!group) fail(t("शाखा मिलेन।","Unknown branch."))
    if(!representative || representative.length>120) fail(t("नाम जाँच्नुहोस्।","Check the representative name."))
    const name=normalize(representative),key=branch+"/"+name
    if(names.has(key)||data.families.some(f=>(!f.ancestry||f.ancestry===group?.id)&&normalize(f.representative)===name))
      fail(t("प्रतिनिधिको नाम दोहोरियो।","Duplicate representative. Check the register."))
    names.add(key)
    if(!["main","cheli"].includes(role)&&!parentRoles.has(role)) fail(t("नाता मिलेन।","Unknown role."))
    if(![married,separated].every(v=>["yes","no"].includes(v))) fail(t("yes वा no लेख्नुहोस्।","Use yes or no for married and separated."))
    if(!["ghormu","bramrang","arukharka","other"].includes(area)||place.length>100||(area==="other"&&!place))
      fail(t("क्षेत्र र ठाउँ जाँच्नुहोस्।","Check area and place. Other requires a place."))
    const row={ref,branch,representative,role,parent,married:married==="yes",separated:separated==="yes",area,place}
    refs.set(ref,row)
    rows.push({row,fail})
  }
  for(const {row,fail} of rows){
    const allowed=parentRoles.get(row.role)
    const parent=refs.get(row.parent)
    if(allowed){
      if(!parent||parent.branch!==row.branch||!allowed.includes(parent.role))
        fail(t("यही शाखाको अभिभावकको सन्दर्भ जाँच्नुहोस्।","Check parent ref, branch and role."))
      if(!row.married||!row.separated) fail(t("विवाहित र छुट्टै बस्ने घर मात्र।","Only married descendants living separately qualify."))
    } else if(row.parent) fail(t("अभिभावक खाली छोड्नुहोस्।","Leave parent blank for main and cheli."))
  }
  if(!rows.length&&!errors.length) errors.push(t("घर थप्नुहोस्।","Add at least one household."))
  return {rows:rows.map(item=>item.row),errors}
}

export function onboarding(root,data,{t,add,button,field,branchLabel,dirty,saveBatch,roles}){
  if(!data.branches) return
  const box=add(root,"details")
  box.id="onboarding"
  box.open=location.hash==="#onboarding"||!!data.pending?.batch
  add(box,"summary",t("एकैपटक धेरै घर थप्नुहोस्","Import households"))
  if(data.pending?.batch){
    for(const row of data.pending.request.rows) add(box,"p",[row.ref,row.representative,roles[row.role],row.parent,row.area,row.place].filter(Boolean).join(" · "))
    return
  }
  if(data.pending||data.queue.length) return add(box,"p",t("पहिले बाँकी परिवर्तन सिङ्क गर्नुहोस्।","Sync pending household changes first."))
  if(!data.branches.length) return add(box,"p",t("पहिले अनलाइन शाखा थप्नुहोस्।","Create an ancestral branch online first."))
  add(box,"p",t("प्रति घर एक पङ्क्ति। नयाँ घर मात्र। कोड सिङ्क भएपछि आउँछ।","One row per new contributing household. Codes are assigned at sync."))
  for(const branch of data.branches) add(box,"small",branchLabel(branch)+" • ")
  add(box,"p",t("ref फरक राख्नुहोस्। branch मा माथिको नम्बर राख्नुहोस्। main र cheli को parent खाली राख्नुहोस्। bhanja वा bhanji को parent मा cheli को ref राख्नुहोस्। son वा daughter को लागि bhanja वा bhanji को ref राख्नुहोस्।","Give each row a unique ref and a branch number above. Leave parent blank for main and cheli. For bhanja or bhanji enter the cheli’s ref. For son or daughter enter the bhanja or bhanji’s ref from this sheet."))
  add(box,"p",t("married र separated मा yes वा no राख्नुहोस्। पछिल्लो पुस्ताका छोरीको योगदान ऐच्छिक हो।","Use yes or no for married and separated. Next-generation daughters are optional.")+" area → ghormu, bramrang, arukharka, other")
  const template=add(box,"a",t("CSV नमुना डाउनलोड","Download CSV template"))
  template.download="households.csv"
  template.href="data:text/csv;charset=utf-8,"+encodeURIComponent("\uFEFF"+header+"\r\n")
  const file=add(add(box,"label",t("CSV फाइल","CSV file")),"input")
  file.type="file"
  file.accept=".csv,.tsv,text/csv"
  const input=field(box,t("वा तालिका टाँस्नुहोस्","Or paste spreadsheet rows"),"textarea",150000,false)
  input.placeholder=header
  input.autocomplete="off"
  const result=add(box,"div")
  result.setAttribute("aria-live","polite")
  input.oninput=()=>{dirty();result.replaceChildren()}
  file.onchange=async()=>{
    const source=file.files[0]
    if(!source) return
    input.value=""
    input.oninput()
    if(source.size>500000) return add(result,"p",t("फाइल धेरै ठूलो छ।","File exceeds 500 KB."))
    try {input.value=await source.text();input.oninput()}
    catch {add(result,"p",t("फाइल खुल्न सकेन।","Could not read file."))}
  }
  const preview=button(box,t("आयात जाँच्नुहोस्","Review import"),()=>{
    result.replaceChildren()
    const {rows,errors}=reviewSheet(input.value,data,t)
    if(errors.length){
      for(const error of errors.slice(0,30)) add(result,"p",error)
      return
    }
    add(result,"strong",t("नयाँ घर","New households")+" · "+rows.length)
    const names=new Map(rows.map(r=>[r.ref,r.representative]))
    for(const [i,row] of rows.entries()){
      const branch=data.branches.find(b=>b.number===row.branch)
      const similar=[
        ...data.families.filter(f=>f.ancestry===branch?.id && nameMatch(f.representative,row.representative)).map(f=>f.code+" · "+f.representative),
        ...rows.slice(0,i).filter(r=>r.branch===row.branch && nameMatch(r.representative,row.representative)).map(r=>r.ref+" · "+r.representative)
      ]
      if(similar.length) add(result,"p",t("मिल्दो नाम जाँच्नुहोस्","Check similar names")+" · "+row.ref+" · "+row.representative+" ↔ "+similar.join(", "))
    }
    for(const r of rows) add(result,"p",[r.ref,r.representative,branchLabel(data.branches.find(b=>b.number===r.branch)),roles[r.role],r.parent&&"← "+names.get(r.parent),r.area,r.place].filter(Boolean).join(" · "))
    button(result,t("घर दर्ता गर्नुहोस्","Confirm import"),async()=>{
      const summary=t("नयाँ घर","New households")+" · "+rows.length
      if(!confirm(summary+"\n"+t("सिङ्क भएपछि स्थायी कोड बन्छ। जारी राख्ने?","Sync will create permanent household codes. Continue?"))) return
      await saveBatch({batch:true,summary,request:{owner:data.owner,rows:rows.map(r=>({...r,registration_id:crypto.randomUUID()}))}})
    })
  })
  box.insertBefore(preview,result)
}
