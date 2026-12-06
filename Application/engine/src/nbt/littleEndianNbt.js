// Minecraft Bedrock Little-Endian NBT Serializer for .mcstructure files

export const TAG = {
  END: 0,
  BYTE: 1,
  SHORT: 2,
  INT: 3,
  LONG: 4,
  FLOAT: 5,
  DOUBLE: 6,
  BYTE_ARRAY: 7,
  STRING: 8,
  LIST: 9,
  COMPOUND: 10,
  INT_ARRAY: 11
};

export class LittleEndianNbtWriter {
  constructor(initialCapacity = 65536) {
    this.buffer = new Uint8Array(initialCapacity);
    this.view = new DataView(this.buffer.buffer);
    this.offset = 0;
  }

  ensureCapacity(additionalBytes) {
    if (this.offset + additionalBytes > this.buffer.length) {
      const newCapacity = Math.max(this.buffer.length * 2, this.offset + additionalBytes + 65536);
      const newBuffer = new Uint8Array(newCapacity);
      newBuffer.set(this.buffer);
      this.buffer = newBuffer;
      this.view = new DataView(this.buffer.buffer);
    }
  }

  writeByte(val) {
    this.ensureCapacity(1);
    this.view.setInt8(this.offset, val);
    this.offset += 1;
  }

  writeShort(val) {
    this.ensureCapacity(2);
    this.view.setInt16(this.offset, val, true); // Little-Endian
    this.offset += 2;
  }

  writeInt(val) {
    this.ensureCapacity(4);
    this.view.setInt32(this.offset, val, true); // Little-Endian
    this.offset += 4;
  }

  writeFloat(val) {
    this.ensureCapacity(4);
    this.view.setFloat32(this.offset, val, true); // Little-Endian
    this.offset += 4;
  }

  writeString(str) {
    const encoder = new TextEncoder();
    const encoded = encoder.encode(str);
    this.writeShort(encoded.length);
    this.ensureCapacity(encoded.length);
    this.buffer.set(encoded, this.offset);
    this.offset += encoded.length;
  }

  /**
   * Write full TAG_Compound without root name prefix
   */
  writeRootCompound(name, compoundObj) {
    this.writeByte(TAG.COMPOUND);
    this.writeString(name || '');
    this.writeCompoundPayload(compoundObj);
  }

  writeNamedTag(tagId, name, payload) {
    this.writeByte(tagId);
    this.writeString(name);
    this.writePayload(tagId, payload);
  }

  writePayload(tagId, payload) {
    switch (tagId) {
      case TAG.BYTE:
        this.writeByte(payload);
        break;
      case TAG.SHORT:
        this.writeShort(payload);
        break;
      case TAG.INT:
        this.writeInt(payload);
        break;
      case TAG.FLOAT:
        this.writeFloat(payload);
        break;
      case TAG.STRING:
        this.writeString(payload);
        break;
      case TAG.COMPOUND:
        this.writeCompoundPayload(payload);
        break;
      case TAG.LIST:
        this.writeListPayload(payload);
        break;
      case TAG.INT_ARRAY: {
        const len = payload ? payload.length : 0;
        this.writeInt(len);
        this.ensureCapacity(len * 4);
        for (let i = 0; i < len; i++) {
          this.view.setInt32(this.offset, payload[i], true);
          this.offset += 4;
        }
        break;
      }
      default:
        throw new Error(`Unsupported NBT Tag ID: ${tagId}`);
    }
  }

  writeCompoundPayload(compoundObj) {
    for (const [key, val] of Object.entries(compoundObj)) {
      if (val === undefined || val === null) continue;
      this.writeNamedTag(val.type, key, val.value);
    }
    this.writeByte(TAG.END);
  }

  writeListPayload(listObj) {
    const itemType = listObj.itemType;
    const items = listObj.items || [];
    this.writeByte(itemType);
    this.writeInt(items.length);

    for (let i = 0; i < items.length; i++) {
      if (itemType === TAG.COMPOUND) {
        this.writeCompoundPayload(items[i]);
      } else if (itemType === TAG.LIST) {
        this.writeListPayload(items[i]);
      } else if (itemType === TAG.INT) {
        this.writeInt(items[i]);
      } else if (itemType === TAG.STRING) {
        this.writeString(items[i]);
      } else {
        this.writePayload(itemType, items[i]);
      }
    }
  }

  getBytes() {
    return this.buffer.slice(0, this.offset);
  }
}

export class LittleEndianNbtReader {
  constructor(arrayBufferOrUint8Array, { strict = false } = {}) {
    this.strict = strict;
    if (arrayBufferOrUint8Array instanceof Uint8Array) {
      this.buffer = arrayBufferOrUint8Array;
    } else {
      this.buffer = new Uint8Array(arrayBufferOrUint8Array);
    }
    this.view = new DataView(this.buffer.buffer, this.buffer.byteOffset, this.buffer.byteLength);
    this.offset = 0;
  }

  readByte() {
    const val = this.view.getInt8(this.offset);
    this.offset += 1;
    return val;
  }

  readShort() {
    const val = this.view.getInt16(this.offset, true);
    this.offset += 2;
    return val;
  }

  readInt() {
    const val = this.view.getInt32(this.offset, true);
    this.offset += 4;
    return val;
  }

  readLong() {
    const low = this.view.getInt32(this.offset, true);
    const high = this.view.getInt32(this.offset + 4, true);
    this.offset += 8;
    return BigInt(high) * 0x100000000n + BigInt(low >>> 0);
  }

  readFloat() {
    const val = this.view.getFloat32(this.offset, true);
    this.offset += 4;
    return val;
  }

  readDouble() {
    const val = this.view.getFloat64(this.offset, true);
    this.offset += 8;
    return val;
  }

  readString() {
    const len = this.view.getUint16(this.offset, true);
    this.offset += 2;
    if (this.offset + len > this.buffer.length) throw new Error('Truncated NBT string.');
    const strBytes = this.buffer.subarray(this.offset, this.offset + len);
    this.offset += len;
    return new TextDecoder().decode(strBytes);
  }

  readByteArray() {
    const len = this.readInt();
    if (this.strict && (len<0 || this.offset+len>this.buffer.length)) throw new Error('Invalid or truncated NBT byte array.');
    const arr = this.buffer.subarray(this.offset, this.offset + len);
    this.offset += len;
    return arr;
  }

  readIntArray() {
    const len = this.readInt();
    if (this.strict && (len<0 || len>10000000 || this.offset+len*4>this.buffer.length)) throw new Error('Invalid or truncated NBT integer array.');
    if (len <= 0 || len > 10000000) return new Int32Array(0);
    const arr = new Int32Array(len);
    for (let i = 0; i < len; i++) {
      arr[i] = this.readInt();
    }
    return arr;
  }

  readPayload(tagId) {
    switch (tagId) {
      case TAG.BYTE: return this.readByte();
      case TAG.SHORT: return this.readShort();
      case TAG.INT: return this.readInt();
      case TAG.LONG: return this.readLong();
      case TAG.FLOAT: return this.readFloat();
      case TAG.DOUBLE: return this.readDouble();
      case TAG.BYTE_ARRAY: return this.readByteArray();
      case TAG.STRING: return this.readString();
      case TAG.LIST: return this.readList();
      case TAG.COMPOUND: return this.readCompound();
      case TAG.INT_ARRAY: return this.readIntArray();
      default:
        throw new Error(`Unknown NBT Tag: ${tagId} at offset ${this.offset}`);
    }
  }

  readCompound() {
    const result = {};
    const types = {};
    Object.defineProperty(result, '__nbtTypes', {value: types});
    while (this.offset < this.buffer.length) {
      const tagId = this.readByte();
      if (tagId === TAG.END) return result;
      if (tagId < 0 || tagId > 11) {
        if (this.strict) throw new Error(`Unsupported NBT tag ${tagId}.`);
        break;
      }
      try {
        const name = this.readString();
        const val = this.readPayload(tagId);
        result[name] = val;
        types[name] = tagId;
      } catch (e) {
        if (this.strict) throw e;
        break;
      }
    }
    if (this.strict) throw new Error('Truncated NBT compound.');
    return result;
  }

  readList() {
    const itemType = this.readByte();
    const length = this.readInt();
    const items = [];
    if (this.strict && (length<0 || length>10000000)) throw new Error('Invalid NBT list length.');
    if (length <= 0 || length > 10000000) return items;
    for (let i = 0; i < length && this.offset < this.buffer.length; i++) {
      try {
        items.push(this.readPayload(itemType));
      } catch (e) {
        if (this.strict) throw e;
        break;
      }
    }
    if (this.strict && items.length!==length) throw new Error('Truncated NBT list.');
    return items;
  }

  readRootCompound() {
    if (this.offset >= this.buffer.length) {
      throw new Error('Unexpected end of NBT buffer');
    }
    const rootTag = this.readByte();
    if (rootTag !== TAG.COMPOUND) {
      throw new Error(`Expected root TAG_COMPOUND, got ${rootTag}`);
    }
    let name = '';
    if (this.offset + 2 <= this.buffer.length) {
      const len = this.view.getUint16(this.offset, true);
      if (len === 0) {
        this.offset += 2;
        name = '';
      } else {
        const afterNameOffset = this.offset + 2 + len;
        const firstByte = this.buffer[this.offset];
        const isFirstByteValidTag = (firstByte >= 0 && firstByte <= 11);

        let looksLikeValidNamedTag = false;
        if (afterNameOffset <= this.buffer.length) {
          const tagAfter = afterNameOffset === this.buffer.length ? 0 : this.buffer[afterNameOffset];
          if (tagAfter >= 0 && tagAfter <= 11) {
            let validChars = true;
            for (let i = 0; i < len; i++) {
              const code = this.buffer[this.offset + 2 + i];
              if (code < 32 || code > 126) {
                validChars = false;
                break;
              }
            }
            if (validChars) looksLikeValidNamedTag = true;
          }
        }

        if (looksLikeValidNamedTag) {
          name = this.readString();
        } else if (isFirstByteValidTag) {
          // Anonymous compound without 2-byte name length prefix
          name = '';
        } else if (this.offset + 2 + len <= this.buffer.length) {
          name = this.readString();
        } else {
          name = '';
        }
      }
    }
    const payload = this.readCompound();
    return { name, payload };
  }
}

