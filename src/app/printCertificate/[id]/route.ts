import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { NextRequest, NextResponse } from 'next/server'
import { Course, Participation } from '@/payload-types'
import ejs from 'ejs'
import axios, { AxiosError } from 'axios'
import { getUser } from '@/app/(app)/(authenticated)/actions/getUser'

export const GET = async (req: NextRequest, { params }: { params: { id: string } }) => {
  try {
    console.log('API2PDF_KEY:', process.env.API2PDF_KEY)
    const payload = await getPayload({
      config: configPromise,
    })
    const user = await getUser()

    if (!user) {
      return new Response('Unauthorized', { status: 401 })
    }

    const { id: participationId } = await params

     // ambil data participation
    const participation: Participation = await payload.findByID({
      collection: 'participation',
      id: participationId,
      overrideAccess: false,
      user: user,
    })

    if (!participation) {
      return new Response('Participation not found', { status: 404 })
    }

    const course: Course = participation.course as Course

    const lastModule = course.curriculum?.[course.curriculum.length - 1]
    if (!lastModule || lastModule.blockType !== 'finish') {
      return new Response('Course has no certificate', { status: 400 })
    }

    if (participation.progress !== (course.curriculum?.length ?? 0) - 1) {
      return new Response('Course not finished', { status: 400 })
    }

    if (!('template' in lastModule)) {
      return new Response('Template not found', { status: 400 })
    }

    const html = ejs.render(lastModule.template, {
      name: user?.email,
      courseTitle: course.title,
      date: new Date(participation.updatedAt).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
    })

    console.log('Sending HTML to Api2PDF:', html.substring(0, 200) + '...')
    if (!html || html.trim().length === 0) {
      console.error('Empty HTML generated')
      return new Response('Empty HTML content', { status: 400 })
    }

    if (html.includes('undefined') || html.includes('null')) {
      console.warn('HTML contains undefined values:', html)
    }

    const apiKey = process.env.API2PDF_KEY
    if (!apiKey) {
      throw new Error('API2PDF_KEY is missing from environment variables')
    }

    // Request to Api2PDF
    const pdfResponse = await axios({
      method: 'POST',
      url: 'https://v2.api2pdf.com/chrome/html',
      data: {
        html: html,
        inlinePdf: false,
        fileName: `${course.title}.pdf`,
      },
      headers: {
        Authorization: apiKey,
        'Content-Type': 'application/json',
      },
      timeout: 60000,
      responseType: 'json',
    })

    const fileUrl = pdfResponse.data.pdf 
    if (!fileUrl) {
      console.error("Api2PDF tidak mengembalikan FileUrl:", pdfResponse.data)
      return new Response('Failed to generate PDF', { status: 500 })
    }

    return Response.json({ fileUrl })

    // Unduh file dari URL yang dikasih
    const pdfFile = await axios.get(fileUrl, {
      responseType: 'arraybuffer',
    })
    
  } catch (err) {
    const error = err as AxiosError
    console.error('Api2PDF Error Details:', {
      status: error.response?.status,
      data: error.response?.data,
      message: error.message,
    })
    return new Response('Internal Server Error', { status: 500 })
  }
}