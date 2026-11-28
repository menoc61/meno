#include "pch.h"
#include "Undocumented.h"
#include "Tools.h"
#include "EnumNames.h"
#include "MFTools.h"
#include "FrameGenerator.h"

HRESULT FrameGenerator::EnsureRenderTarget(UINT width, UINT height)
{
    if (!HasD3DManager())
    {
        wil::com_ptr_nothrow<ID2D1Factory> d2d1Factory;
        RETURN_IF_FAILED(D2D1CreateFactory(D2D1_FACTORY_TYPE_MULTI_THREADED, IID_PPV_ARGS(&d2d1Factory)));

        wil::com_ptr_nothrow<IWICImagingFactory> wicFactory;
        RETURN_IF_FAILED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_ALL, IID_PPV_ARGS(&wicFactory)));
        RETURN_IF_FAILED(wicFactory->CreateBitmap(width, height, GUID_WICPixelFormat32bppPBGRA, WICBitmapCacheOnDemand, &_bitmap));

        D2D1_RENDER_TARGET_PROPERTIES props{};
        props.pixelFormat.format = DXGI_FORMAT_B8G8R8A8_UNORM;
        props.pixelFormat.alphaMode = D2D1_ALPHA_MODE_PREMULTIPLIED;
        RETURN_IF_FAILED(d2d1Factory->CreateWicBitmapRenderTarget(_bitmap.get(), props, &_renderTarget));
        RETURN_IF_FAILED(CreateRenderTargetResources(width, height));
    }
    RETURN_IF_FAILED(EnsureSharedMemory(width, height));
    _prevTime = MFGetSystemTime();
    _frame = 0;
    return S_OK;
}

HRESULT FrameGenerator::EnsureSharedMemory(UINT width, UINT height)
{
    if (_view && _width == width && _height == height) return S_OK;
    if (_view) { UnmapViewOfFile(_view); _view = nullptr; }
    if (_mapping) { CloseHandle(_mapping); _mapping = nullptr; }
    if (_event) { CloseHandle(_event); _event = nullptr; }

    auto size = MenoSharedFrameSize(width, height);
    _mapping = OpenFileMappingW(FILE_MAP_READ, FALSE, MENO_VCAM_MAPPING_NAME);
    if (!_mapping) _mapping = OpenFileMappingW(FILE_MAP_READ, FALSE, MENO_VCAM_MAPPING_NAME_LOCAL);
    if (_mapping)
    {
        _view = MapViewOfFile(_mapping, FILE_MAP_READ, 0, 0, size);
        if (!_view)
        {
            WINTRACE(L"Meno FrameGenerator MapViewOfFile failed: %u", GetLastError());
            CloseHandle(_mapping);
            _mapping = nullptr;
        }
    }
    _event = OpenEventW(SYNCHRONIZE, FALSE, MENO_VCAM_EVENT_NAME);
    if (!_event) _event = OpenEventW(SYNCHRONIZE, FALSE, MENO_VCAM_EVENT_NAME_LOCAL);
    _width = width;
    _height = height;
    _lastSeq = 0;
    return S_OK;
}

const bool FrameGenerator::HasD3DManager() const { return _texture != nullptr; }

HRESULT FrameGenerator::SetD3DManager(IUnknown* manager, UINT width, UINT height)
{
    RETURN_HR_IF_NULL(E_POINTER, manager);
    RETURN_HR_IF(E_INVALIDARG, !width || !height);

    RETURN_IF_FAILED(manager->QueryInterface(&_dxgiManager));
    RETURN_IF_FAILED(_dxgiManager->OpenDeviceHandle(&_deviceHandle));

    wil::com_ptr_nothrow<ID3D11Device> device;
    RETURN_IF_FAILED(_dxgiManager->GetVideoService(_deviceHandle, IID_PPV_ARGS(&device)));

    CD3D11_TEXTURE2D_DESC desc(DXGI_FORMAT_B8G8R8A8_UNORM, width, height, 1, 1, D3D11_BIND_SHADER_RESOURCE | D3D11_BIND_RENDER_TARGET);
    RETURN_IF_FAILED(device->CreateTexture2D(&desc, nullptr, &_texture));
    wil::com_ptr_nothrow<IDXGISurface> surface;
    RETURN_IF_FAILED(_texture.copy_to(&surface));

    wil::com_ptr_nothrow<ID2D1Factory> d2d1Factory;
    RETURN_IF_FAILED(D2D1CreateFactory(D2D1_FACTORY_TYPE_MULTI_THREADED, IID_PPV_ARGS(&d2d1Factory)));
    auto props = D2D1::RenderTargetProperties(D2D1_RENDER_TARGET_TYPE_DEFAULT, D2D1::PixelFormat(DXGI_FORMAT_UNKNOWN, D2D1_ALPHA_MODE_PREMULTIPLIED));
    RETURN_IF_FAILED(d2d1Factory->CreateDxgiSurfaceRenderTarget(surface.get(), props, &_renderTarget));

    RETURN_IF_FAILED(CreateRenderTargetResources(width, height));

    RETURN_IF_FAILED(CoCreateInstance(CLSID_VideoProcessorMFT, nullptr, CLSCTX_ALL, IID_PPV_ARGS(&_converter)));
    wil::com_ptr_nothrow<IMFAttributes> atts;
    RETURN_IF_FAILED(_converter->GetAttributes(&atts));
    TraceMFAttributes(atts.get(), L"VideoProcessorMFT");

    wil::com_ptr_nothrow<IMFMediaType> inputType;
    RETURN_IF_FAILED(MFCreateMediaType(&inputType));
    inputType->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
    inputType->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_RGB32);
    MFSetAttributeSize(inputType.get(), MF_MT_FRAME_SIZE, width, height);
    RETURN_IF_FAILED(_converter->SetInputType(0, inputType.get(), 0));

    wil::com_ptr_nothrow<IMFMediaType> outputType;
    RETURN_IF_FAILED(MFCreateMediaType(&outputType));
    outputType->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
    outputType->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_NV12);
    MFSetAttributeSize(outputType.get(), MF_MT_FRAME_SIZE, width, height);
    RETURN_IF_FAILED(_converter->SetOutputType(0, outputType.get(), 0));
    RETURN_IF_FAILED(_converter->ProcessMessage(MFT_MESSAGE_SET_D3D_MANAGER, (ULONG_PTR)manager));

    RETURN_IF_FAILED(EnsureSharedMemory(width, height));
    return S_OK;
}

HRESULT FrameGenerator::CreateRenderTargetResources(UINT width, UINT height)
{
    assert(_renderTarget);
    RETURN_IF_FAILED(_renderTarget->CreateSolidColorBrush(D2D1::ColorF(1, 1, 1, 1), &_whiteBrush));
    RETURN_IF_FAILED(DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED, __uuidof(IDWriteFactory), (IUnknown**)&_dwrite));
    RETURN_IF_FAILED(_dwrite->CreateTextFormat(L"Segoe UI", nullptr, DWRITE_FONT_WEIGHT_NORMAL, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, 36, L"", &_textFormat));
    RETURN_IF_FAILED(_textFormat->SetParagraphAlignment(DWRITE_PARAGRAPH_ALIGNMENT_CENTER));
    RETURN_IF_FAILED(_textFormat->SetTextAlignment(DWRITE_TEXT_ALIGNMENT_CENTER));
    _width = width;
    _height = height;
    return S_OK;
}

HRESULT FrameGenerator::CopySharedFrame(BYTE* dest, DWORD destLen, LONG destStride)
{
    EnsureSharedMemory(_width, _height);
    if (!_view) return E_FAIL;
    auto* header = reinterpret_cast<const MenoSharedFrameHeader*>(_view);
    if (header->magic != MENO_VCAM_MAGIC || header->version != MENO_VCAM_VERSION) return E_FAIL;
    if (header->width != _width || header->height != _height) return E_FAIL;

    const auto* src = reinterpret_cast<const BYTE*>(_view) + sizeof(MenoSharedFrameHeader);
    UINT srcStride = header->stride ? header->stride : _width * MENO_VCAM_BYTES_PER_PIXEL;
    for (UINT y = 0; y < _height; y++)
    {
        auto* d = dest + (size_t)y * destStride;
        const auto* s = src + (size_t)y * srcStride;
        memcpy(d, s, min((UINT)destStride, srcStride));
    }
    _lastSeq = header->seq;
    return S_OK;
}

HRESULT FrameGenerator::Generate(IMFSample* sample, REFGUID format, IMFSample** outSample)
{
    RETURN_HR_IF_NULL(E_POINTER, sample);
    RETURN_HR_IF_NULL(E_POINTER, outSample);
    *outSample = nullptr;

    EnsureSharedMemory(_width, _height);
    bool haveFrame = false;
    if (_view)
    {
        auto* header = reinterpret_cast<const MenoSharedFrameHeader*>(_view);
        haveFrame = header->magic == MENO_VCAM_MAGIC && header->version == MENO_VCAM_VERSION && header->width == _width && header->height == _height;
    }

    wil::com_ptr_nothrow<IMFMediaBuffer> mediaBuffer;
    if (HasD3DManager())
    {
        // GPU path: write into a CPU staging texture via D2D render target is complex; for MVP, render to WIC/CPU if no D3D bitmap path.
        // Simpler: use D2D to draw placeholder or blit; for real frames, fall back to CPU path by not using D3D manager.
        // But SetD3DManager was called. We'll draw placeholder with D2D and for shared frame, write via mapped staging.
    }

    // CPU/WIC path or GPU with D2D drawing
    if (_renderTarget)
    {
        _renderTarget->BeginDraw();
        _renderTarget->Clear(D2D1::ColorF(0.05f, 0.05f, 0.08f, 1.0f));

        if (haveFrame)
        {
            // Draw shared frame pixels via WIC bitmap update. For simplicity in MVP, copy into WIC bitmap and draw.
            if (_bitmap)
            {
                WICRect rect{ 0, 0, (INT)_width, (INT)_height };
                wil::com_ptr_nothrow<IWICBitmapLock> lock;
                if (SUCCEEDED(_bitmap->Lock(&rect, WICBitmapLockWrite, &lock)))
                {
                    UINT size = 0, stride = 0;
                    WICInProcPointer ptr = nullptr;
                    if (SUCCEEDED(lock->GetDataPointer(&size, &ptr)) && SUCCEEDED(lock->GetStride(&stride)))
                    {
                        CopySharedFrame(reinterpret_cast<BYTE*>(ptr), size, stride);
                    }
                }
                _renderTarget->DrawBitmap(wil::com_ptr_nothrow<ID2D1Bitmap>().get()); // no-op, WIC target already has pixels
            }
        }

        if (!haveFrame)
        {
            wchar_t text[256];
            auto len = wsprintf(text, L"Meno Camera\nWaiting for video…\n%u x %u", _width, _height);
            wil::com_ptr_nothrow<IDWriteTextLayout> layout;
            if (SUCCEEDED(_dwrite->CreateTextLayout(text, len, _textFormat.get(), (FLOAT)_width, (FLOAT)_height, &layout)))
            {
                _renderTarget->DrawTextLayout(D2D1::Point2F(0, 0), layout.get(), _whiteBrush.get());
            }
        }

        _renderTarget->EndDraw();
    }

    if (HasD3DManager())
    {
        RETURN_IF_FAILED(sample->RemoveAllBuffers());
        RETURN_IF_FAILED(MFCreateDXGISurfaceBuffer(__uuidof(ID3D11Texture2D), _texture.get(), 0, 0, &mediaBuffer));
        RETURN_IF_FAILED(sample->AddBuffer(mediaBuffer.get()));

        if (format == MFVideoFormat_NV12)
        {
            assert(_converter);
            RETURN_IF_FAILED(_converter->ProcessInput(0, sample, 0));
            MFT_OUTPUT_DATA_BUFFER buffer = {};
            DWORD status = 0;
            RETURN_IF_FAILED(_converter->ProcessOutput(0, 1, &buffer, &status));
            *outSample = buffer.pSample;
        }
        else
        {
            sample->AddRef();
            *outSample = sample;
        }
        _frame++;
        return S_OK;
    }

    RETURN_IF_FAILED(sample->GetBufferByIndex(0, &mediaBuffer));
    wil::com_ptr_nothrow<IMF2DBuffer2> buffer2D;
    BYTE* scanline; LONG pitch; BYTE* start; DWORD length;
    RETURN_IF_FAILED(mediaBuffer->QueryInterface(IID_PPV_ARGS(&buffer2D)));
    RETURN_IF_FAILED(buffer2D->Lock2DSize(MF2DBuffer_LockFlags_Write, &scanline, &pitch, &start, &length));

    HRESULT hr = S_OK;
    if (_bitmap)
    {
        wil::com_ptr_nothrow<IWICBitmapLock> lock;
        hr = _bitmap->Lock(nullptr, WICBitmapLockRead, &lock);
        if (SUCCEEDED(hr))
        {
            UINT w, h; hr = lock->GetSize(&w, &h);
            if (SUCCEEDED(hr))
            {
                UINT wicStride; WICInProcPointer wicPointer; UINT wicSize;
                hr = lock->GetStride(&wicStride);
                if (SUCCEEDED(hr)) hr = lock->GetDataPointer(&wicSize, &wicPointer);
                if (SUCCEEDED(hr))
                {
                    if (format == MFVideoFormat_NV12)
                        hr = RGB32ToNV12(wicPointer, wicSize, wicStride, w, h, scanline, length, pitch);
                    else
                    {
                        hr = (wicSize != length || wicStride != (UINT)pitch) ? E_FAIL : S_OK;
                        if (SUCCEEDED(hr) && wicPointer) CopyMemory(scanline, wicPointer, length);
                    }
                    if (SUCCEEDED(hr)) { _frame++; sample->AddRef(); *outSample = sample; }
                }
            }
        }
    }
    buffer2D->Unlock2D();
    return hr;
}
