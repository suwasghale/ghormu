// Suggestions only. Keep the spelling entered by the family, including overrides.
const common = {
  Suwas:"सुवास", Suvas:"सुवास", Subash:"सुबास", Ghale:"घले", Tamang:"तामाङ", Gongba:"गोङ्बा",
  Pema:"पेमा", Kami:"कामी", Tenjen:"तेन्जेन", Dawa:"दावा", Buddi:"बुद्धि", Sagar:"सागर",
  Sherpa:"शेर्पा", Nima:"निमा", Sarki:"सर्की", Karchhomo:"कार्छोमो", Butti:"बुट्टी",
  Lhasa:"ल्हासा", Dil:"दिल", Nurpu:"नुर्पु", Gyurmi:"ग्युर्मी", Risang:"रिसाङ",
  Maya:"माया", Ram:"राम", Sita:"सीता", Hari:"हरि", Krishna:"कृष्ण", Shyam:"श्याम",
  Raj:"राज", Kumar:"कुमार", Kumari:"कुमारी", Bahadur:"बहादुर", Lama:"लामा",
  Sunita:"सुनिता", Ramesh:"रमेश", Prakash:"प्रकाश", Bikash:"विकास", Anil:"अनिल",
}
const dictionary = new Map()
for (const [en,ne] of Object.entries(common)) {
  dictionary.set(en.toLowerCase(),ne)
  if (!dictionary.has(ne)) dictionary.set(ne,en)
}
const consonants = {
  chh:"छ",kh:"ख",gh:"घ",ch:"च",jh:"झ",th:"थ",dh:"ध",ph:"फ",bh:"भ",sh:"श",ng:"ङ",
  k:"क",g:"ग",j:"ज",t:"त",d:"द",n:"न",p:"प",b:"ब",m:"म",y:"य",r:"र",l:"ल",
  w:"व",s:"स",h:"ह",v:"व",f:"फ",c:"क",z:"ज",q:"क",x:"क्स",
}
const vowels = {aa:"आा",ee:"ईी",ii:"ईी",oo:"ऊू",uu:"ऊू",ai:"ऐै",au:"औौ",a:"अा",i:"इि",u:"उु",e:"एे",o:"ओो"}
const tokens = Object.keys({...consonants,...vowels}).sort((a,b)=>b.length-a.length)
const roman = new Map(Object.entries(consonants).reverse().map(([k,v])=>[v,k]))
for (const [k,v] of Object.entries(vowels)) {
  roman.set(v[0],k)
  roman.set(v[1],k)
}
for (const [k,v] of Object.entries({"ट":"t","ठ":"th","ड":"d","ढ":"dh","ण":"n","ञ":"ny","ष":"sh","ं":"n","ँ":"n","ृ":"ri","ऋ":"Ri","्":""})) roman.set(k,v)

function convert(word) {
  const lower = word.toLowerCase()
  if (dictionary.has(lower)) return dictionary.get(lower)
  let out = ""
  if (/^[a-z]+$/.test(lower)) {
    let after = false
    for (let i=0;i<lower.length;) {
      const key = tokens.find(token=>lower.startsWith(token,i))
      if (!key) return word
      i+=key.length
      if (vowels[key]) {
        if (!after || key!=="a" || i===lower.length) out+=vowels[key][after?1:0]
        after=false
      } else {
        out+=(after?"्":"")+consonants[key]
        after=true
      }
    }
    return out
  }
  for (const [i,c] of Array.from(word).entries()) {
    out+=roman.get(c)??c
    if (/[क-ह]/u.test(c) && /[क-ह]/u.test(word[i+1]??"")) out+="a"
  }
  return out.charAt(0).toUpperCase()+out.slice(1)
}

export function suggestName(value) {
  const input = (value??"").trim().normalize("NFC")
  if (!input || (/[a-z]/i.test(input) && /[ऀ-ॿ]/u.test(input))) return ""
  const result=input.replace(/[a-z]+|[ऀ-ॿ]+/giu,convert)
  return result===input || result.length>120 ? "" : result
}

export function bothNames(name, alternate = "") {
  return [name,alternate].filter(Boolean).join(" / ")
}

// Use the same helper for the encrypted wizard, branch and person forms.
export function pairedInput(primary, other, saved = "") {
  let edited = false
  function reset(value = "") {
    edited = !!value && value !== suggestName(primary.value)
    other.value = value || suggestName(primary.value)
  }
  primary.addEventListener("input",()=>{
    if (!primary.value.trim()) edited=false
    if (!edited) other.value=suggestName(primary.value)
  })
  other.addEventListener("input",()=>{edited=true})
  reset(saved)
  return reset
}
