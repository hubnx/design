<Frame name="Farm stand" w={816} h={1056} flex="col" bg="#FFF2C9" px={48} py={30}>
  <Frame name="Market sign ⇄" w="fill" h="fill" flex="col" gap={24}>
    <Frame name="Grower" w="fill" h="fill" flex="col" items="center" justify="center" gap={14}>
      <Text name="Farm" w="fill" textAlign="center" font="DM Sans" weight={800} size={28} letterSpacing="14%" color="#254D31">HONEY HILL FARM</Text>
      <Frame name="Tomato decoration?" w="fill" h="hug" flex="row" items="center" justify="center" gap={28}>
        <Vector name="Left sprig" w={106} h={88} bg="#254D31" d="M106 83Q42 89 21 45Q62 43 106 83Z M88 60Q35 47 32 0Q77 9 88 60Z M35 39Q1 33 0 10Q27 8 35 39Z" />
        <Vector name="Tomato" w={222} h={178} bg="#B42E1F" fillRule="evenodd" d="M110 52C12 4 -33 113 32 159Q69 186 111 174C202 197 254 88 197 51Q168 31 110 52Z M29 115Q16 72 65 62Q36 79 29 115Z M102 46Q77 44 57 19Q91 18 106 33Q105 16 116 0L126 6Q114 23 116 35Q134 10 171 16Q147 44 121 46L143 67L111 56L76 72Z" />
        <Vector name="Right sprig" w={106} h={88} bg="#254D31" d="M0 83Q64 89 85 45Q44 43 0 83Z M18 60Q71 47 74 0Q29 9 18 60Z M71 39Q105 33 106 10Q79 8 71 39Z" />
      </Frame>
      <Text name="Headline" w="fill" textAlign="center" font="Lora" weight={700} size={116} lineHeight="110%" color="#B42E1F">Farm Stand</Text>
      <Text name="Hours" w="fill" textAlign="center" font="DM Sans" weight={700} size={32} color="#254D31">Saturday, June 12 · 8 am to noon</Text>
    </Frame>
    <Frame name="Price board" w="fill" h="fill" flex="col" justify="center" gap={22}>
      <Rectangle name="Top rule?" w="fill" h={5} bg="#254D31" />
      <Frame name="Tomatoes" w="fill" h="hug" flex="row" items="center" gap={16}>
        <Text name="Tomato variety" w="fill" font="Lora" weight={600} size={38} color="#254D31">Heirloom tomatoes</Text>
        <Text name="Tomato price" font="DM Sans" weight={700} size={32} color="#B42E1F">$4 / lb</Text>
      </Frame>
      <Rectangle name="First rule?" w="fill" h={2} bg="#B6B58A" />
      <Frame name="Berries" w="fill" h="hug" flex="row" items="center" gap={16}>
        <Text name="Berry variety" w="fill" font="Lora" weight={600} size={38} color="#254D31">Strawberries</Text>
        <Text name="Berry price" font="DM Sans" weight={700} size={32} color="#B42E1F">$6 / pint</Text>
      </Frame>
      <Rectangle name="Second rule?" w="fill" h={2} bg="#B6B58A" />
      <Frame name="Herbs" w="fill" h="hug" flex="row" items="center" gap={16}>
        <Text name="Herb variety" w="fill" font="Lora" weight={600} size={38} color="#254D31">Sweet basil</Text>
        <Text name="Herb price" font="DM Sans" weight={700} size={32} color="#B42E1F">$2 / bunch</Text>
      </Frame>
      <Rectangle name="Bottom rule?" w="fill" h={5} bg="#254D31" />
      <Frame name="Stop by" w="fill" h="hug" flex="col" gap={6}>
        <Text name="Address" w="fill" textAlign="center" font="DM Sans" weight={800} size={32} color="#254D31">86 Mill Road, Davis</Text>
        <Text name="Payment" w="fill" textAlign="center" font="DM Sans" weight={500} size={24} color="#254D31">Self-serve · Leave cash in the green box</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
