import { csvCell, toCsv } from '../src/utils/csv';

describe('csv', () => {
  it('leaves ordinary cells alone and writes null and undefined as empty', () => {
    expect(csvCell('AG101')).toBe('AG101');
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell(12.5)).toBe('12.5');
    expect(csvCell(true)).toBe('true');
  });

  it('prefixes a quote when a text cell could run as a spreadsheet formula', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('-2')).toBe("'-2");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('\tcmd')).toBe("'\tcmd");
  });

  it('does not touch a negative number: it is data', () => {
    expect(csvCell(-0.4)).toBe('-0.4');
  });

  it('quotes cells with a comma, a quote or a line break, and doubles the quotes', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('one\ntwo')).toBe('"one\ntwo"');
  });

  it('writes the header and rows with CRLF line ends and a final line end', () => {
    expect(toCsv(['a', 'b'], [[1, 'x,y'], [null, 'z']])).toBe('a,b\r\n1,"x,y"\r\n,z\r\n');
    expect(toCsv(['a'], [])).toBe('a\r\n');
  });
});
