// Small offline OOXML writer. Only fixed sheet names, inline text and exact paise
// are supported. No formulas, links, external references or network requests.
const encoder = new TextEncoder()
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  let value = i
  for (let n = 0; n < 8; n++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0)
  return value
})

// ZIP "store" method. Office accepts uncompressed parts and this also works
// offline in browsers without CompressionStream.
function zip(files) {
  const body = [], directory = []
  let offset = 0, size = 0
  const u16 = n => [n & 255, (n >>> 8) & 255]
  const u32 = n => [...u16(n), ...u16(n >>> 16)]
  for (const [path, xml] of Object.entries(files)) {
    const name = encoder.encode(path), data = encoder.encode(xml)
    let crc = 0xffffffff
    for (const byte of data) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
    const fields = [...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(33),
      ...u32(~crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)]
    const header = Uint8Array.from([...u32(0x04034b50), ...fields, ...name])
    const record = Uint8Array.from([...u32(0x02014b50), ...u16(20), ...fields,
      ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset), ...name])
    body.push(header, data)
    directory.push(record)
    offset += header.length + data.length
    size += record.length
  }
  const end = Uint8Array.from([...u32(0x06054b50), ...u32(0), ...u16(directory.length),
    ...u16(directory.length), ...u32(size), ...u32(offset), ...u16(0)])
  return new Blob([...body, ...directory, end], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })
}

function escapeXml(value) {
  return String(value).replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "")
    .replace(/_x[\da-f]{4}_/gi, match => "_x005F_" + match.slice(1))
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")
}

const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
const relationships = items => '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  items.map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${rel}/${type}" Target="${target}"/>`).join("") + "</Relationships>"

const styles = `<styleSheet xmlns="${main}">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF214F3D"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="3"><xf xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf xfId="0" numFmtId="4" applyNumberFormat="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`

function worksheet(rows) {
  const widths = rows[0].map((_, i) => {
    let width = 16
    for (const row of rows) width = Math.min(42, Math.max(width, String(row[i] ?? "").length + 5))
    return `<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`
  })
  const data = rows.map((row, i) => {
    const cells = row.map(value => {
      if (value == null) return "<c/>"
      if (typeof value === "bigint") {
        const magnitude = value < 0n ? -value : value
        const amount = (value < 0n ? "-" : "") + magnitude / 100n + "." + String(magnitude % 100n).padStart(2, "0")
        // Excel guarantees only 15 significant digits for numeric values.
        if (magnitude <= 999999999999999n) return `<c s="2"><v>${amount}</v></c>`
        value = amount
      }
      return `<c t="inlineStr" s="${i ? 0 : 1}"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`
    })
    return `<row r="${i + 1}"${i ? "" : ' ht="32" customHeight="1"'}>${cells.join("")}</row>`
  })
  const last = String.fromCharCode(64 + widths.length)
  return `<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.join("")}</cols><sheetData>${data.join("")}</sheetData><autoFilter ref="A1:${last}${rows.length}"/></worksheet>`
}

export function workbook(sheets) {
  const files = { "_rels/.rels": relationships([["officeDocument", "xl/workbook.xml"]]), "xl/styles.xml": styles }
  const types = [["workbook.xml","sheet.main"], ["styles.xml","styles"]]
  const links = []
  const names = sheets.map(([name, rows], i) => {
    const path = "worksheets/sheet" + (i + 1) + ".xml"
    files["xl/" + path] = worksheet(rows)
    types.push([path, "worksheet"])
    links.push(["worksheet", path])
    return `<sheet name="${escapeXml(name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`
  })
  files["xl/workbook.xml"] = `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${names.join("")}</sheets></workbook>`
  files["xl/_rels/workbook.xml.rels"] = relationships([...links, ["styles","styles.xml"]])
  files["[Content_Types].xml"] = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    types.map(([path, type]) => `<Override PartName="/xl/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${type}+xml"/>`).join("") + "</Types>"
  return zip(files)
}
