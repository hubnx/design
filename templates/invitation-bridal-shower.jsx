<Frame name="Bridal shower invitation" w={480} h={672} flex="col" bg="#FCE9EC">
  <Frame name="Invitation ⇄" w="fill" h="fill" flex="col" px={26} py={17} gap={18}>
    <Frame name="Portrait ⇄" w="fill" h="fill" flex="col" gap={14} items="center" justify="center">
      <Ellipse name="Bride photo?" w={192} h={192} fills={[linearGradient([['#E6B1B9', 0], ['#FFE2CA', 0.55], ['#CEB3CA', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })]} />
      <Vector name="Bow decoration?" w={116} h={52} fillRule="evenodd" bg="#962B56" d="M58 19C25 -4 2 -9 0 16C-2 38 27 33 52 23Q40 39 16 44L29 52Q49 44 58 25Q67 44 87 52L100 44Q76 39 64 23C89 33 118 38 116 16C114 -9 91 -4 58 19Z M51 20C30 8 9 0 8 16C7 30 28 26 51 20Z M65 20C86 8 107 0 108 16C109 30 88 26 65 20Z" />
    </Frame>
    <Frame name="Invitation" w="fill" h="hug" flex="col" items="center" justify="center" gap={16}>
      <Frame name="Bride" w="fill" h="hug" flex="col" gap={6}>
        <Text name="Event" w="fill" textAlign="center" font="Montserrat" weight={600} size={14} letterSpacing="16%" color="#702444">A BRIDAL SHOWER FOR</Text>
        <Text name="Name" w="fill" textAlign="center" font="Playfair Display" italic size={58} lineHeight="120%" color="#962B56">Nina Flores</Text>
      </Frame>
      <Frame name="Tea" w="fill" h="hug" flex="col" gap={7}>
        <Text name="Date and time" w="fill" textAlign="center" font="Montserrat" size={17} weight={600} color="#4B2034">Sunday, April 18 at 2 pm</Text>
        <Text name="Venue" w="fill" textAlign="center" font="Playfair Display" size={24} weight={600} color="#702444">The Rose Tea Room</Text>
        <Text name="Address" w="fill" textAlign="center" font="Montserrat" size={15} color="#4B2034">64 Garden Lane, Savannah</Text>
      </Frame>
      <Rectangle name="Rule?" w={54} h={2} bg="#962B56" />
      <Text name="RSVP" w="fill" textAlign="center" font="Montserrat" size={14} weight={600} color="#702444">Reply to Bea by April 4 · (912) 555-0115</Text>
    </Frame>
  </Frame>
</Frame>
